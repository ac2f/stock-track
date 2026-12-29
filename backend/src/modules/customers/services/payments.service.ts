import { toKurus } from '../../../common/money/vat-calc';
import { adjustInstallment } from '../../fiscal/installment-link';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  EntityManager,
  FindOptionsWhere,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import {
  buildPaginatedResult,
  PaginatedResult,
} from '../../../common/dto/paginated-result';
import { PaymentMethod } from '../../../common/enums/payment-method.enum';
import { UserRole } from '../../../common/enums/user-role.enum';
import { PaymentDirection } from '../../../common/enums/payment-direction.enum';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { LedgerEntryType } from '../../../common/enums/ledger-entry-type.enum';
import { roundMoney } from '../../../common/utils/area.util';
import { trDayEndOf, trDayStartOf } from '../../../common/utils/tr-day.util';
import { priceWithoutVat } from '../../../common/money/vat-calc';
import { BankAccountsService } from '../../bank-accounts/bank-accounts.service';
import { UsersService } from '../../users/users.service';
import { ShopAccessService } from '../../shops/shop-access.service';
import { CurrencyService } from '../../currency/currency.service';
import { BankTxMatchType } from '../../bank-reconciliation/entities/bank-transaction.entity';
import { releaseBankMatch } from '../../bank-reconciliation/release-match';
import { Payment } from '../entities/payment.entity';
import { CustomerLedgerEntry } from '../entities/customer-ledger-entry.entity';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { UpdatePaymentDto } from '../dto/update-payment.dto';
import { ConvertLegacyDebtCloseDto } from '../dto/convert-legacy-debt-close.dto';
import { QueryCustomerPaymentsDto } from '../dto/query-payment.dto';
import { closingDifference } from './debt-close';
import { CustomerAccountService } from './customer-account.service';
import { ShopContext } from '../../../common/shop/shop-context';

/** Fazla ödemeyi borç kapatmada sıfırlayan düzeltmenin açıklaması. */
export const OVERPAY_DESC = 'Fazla ödeme (borç kapatma — alacak bakiyesi oluşturulmadı)';

/** Baz tutarın cariye işlenecek kısmı: KDV'li tahsilatta KDV hariç, değilse tamamı. */
export function ledgerAmountOf(baseAmount: number, vatRate?: number | null): number {
  return vatRate && vatRate > 0 ? priceWithoutVat(baseAmount, vatRate) : baseAmount;
}

/** Cari açıklamasına eklenen KDV notu: "KDV dahil 1.200,00 · KDV %20: 200,00". */
export function vatNote(baseAmount: number, vatRate?: number | null): string {
  if (!vatRate || vatRate <= 0) return '';
  const tr = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const vat = roundMoney(baseAmount - ledgerAmountOf(baseAmount, vatRate));
  return ` — KDV dahil ${tr(baseAmount)} (KDV %${vatRate.toLocaleString('tr-TR')}: ${tr(vat)})`;
}

/** Borcu olmayan caride borç kapatma denemesi. */
export const NO_DEBT_MSG = 'Bu carinin kapatılacak borcu yok.';

export interface PaymentResult {
  payment: Payment;
  currentBalance: number;
}

/**
 * Geçmiş ödemede/cari hareketinde düzenleme-silme için izin verilen azami yaş
 * (gün). İşletme Sahibi bu pencereyle sınırlı değildir: yanlışlıkla girilmiş
 * bir kayıt sonradan fark edilse de geri alınabilir.
 */
export const EDIT_WINDOW_DAYS = 3;

/** Geri alma yetkisi dükkâna göredir: işletmenin yöneticisi kendi kayıtlarında sistem sahibi gibi sınırsızdır. */
export function undoRole(shop: { isOwner: boolean; isAdmin: boolean } | undefined): UserRole {
  return shop?.isOwner || shop?.isAdmin ? UserRole.OWNER : UserRole.EMPLOYEE;
}

/** Kaydı düzenleyen/silen kişi yaş penceresinden muaf mı (Sahip mi)? */
export function isUnrestrictedActor(actorRole?: string): boolean {
  return actorRole === UserRole.OWNER;
}

export interface LegacyDebtClose {
  ledgerEntryId: string;
  customerId: string;
  customerName: string;
  amount: number;
  occurredAt: Date;
  description?: string | null;
}

@Injectable()
export class PaymentsService {
  private readonly defaultCurrency: string;

  constructor(
    @InjectRepository(Payment)
    private readonly paymentsRepo: Repository<Payment>,
    @InjectRepository(CustomerLedgerEntry)
    private readonly ledgerRepo: Repository<CustomerLedgerEntry>,
    private readonly accountService: CustomerAccountService,
    private readonly usersService: UsersService,
    private readonly bankAccountsService: BankAccountsService,
    private readonly currencyService: CurrencyService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
    configService: ConfigService,
    // Parayı teslim alan çalışanın bu dükkânın personeli olduğunu doğrular (bkz. assertShopStaff).
    private readonly access?: ShopAccessService,
  ) {
    this.defaultCurrency =
      configService.get<string>('business.defaultCurrency') ?? 'TRY';
  }

  /**
   * Müşteriden tahsilat (INCOMING) veya malzeme sahibine ödeme (OUTGOING) kaydeder.
   * Tek transaction içinde:
   *  1) yöntem kuralını doğrular (nakit→çalışan / havale→banka),
   *  2) yabancı para ise baz tutara çevirir,
   *  3) cariye CREDIT (tahsilat) / DEBIT (sahibe ödeme) uygular,
   *  4) ödemeyi balance_after ile kaydeder.
   *
   * `requireDebt`: borç kapatmada borcun hâlâ durduğu kilit altında doğrulanır; iki kez
   * basılan (ya da iki kişinin aynı anda yaptığı) kapatma ikinci bir tahsilat yazmaz.
   */
  async create(
    customerId: string,
    dto: CreatePaymentDto,
    opts: {
      requireDebt?: boolean;
      /** Tahsilatın bağlandığı kayıt (ör. taksit): müşteri kilitliyken, AYNI işlemde denetlenir ve yazılır. */
      link?: { check: (m: EntityManager) => Promise<void>; attach: (m: EntityManager, p: Payment) => Promise<void> };
    } = {},
  ): Promise<PaymentResult> {
    await this.validateMethod(dto);
    const direction = dto.direction ?? PaymentDirection.INCOMING;
    const occurredAt = dto.paymentDate ? new Date(dto.paymentDate) : ShopContext.now();
    const currency = (dto.currency ?? this.defaultCurrency).toUpperCase();
    const { amount: baseAmount, rate: exchangeRate } =
      await this.currencyService.convert(
        dto.amount,
        currency,
        this.currencyService.baseCurrency,
        occurredAt,
      );

    const closeDebt = dto.closeDebt === true;
    // KDV'li tahsilat: para tam girer, cari (KDV hariç işlediği için) yalnız KDV hariç kısım kadar düşer.
    const vatRate = this.resolveVatRate(dto.vatRate, direction);
    const ledgerAmount = ledgerAmountOf(baseAmount, vatRate);

    const result = await this.dataSource.transaction(async (manager) => {
      // Kapatılacak fark, müşteri kilitliyken ve hiçbir şey yazılmadan belirlenir.
      const closing =
        closeDebt && direction === PaymentDirection.INCOMING && dto.expectedBalance != null
          ? closingDifference(await this.accountService.lockBalance(manager, customerId), ledgerAmount, dto.expectedBalance, dto.collectedOffline)
          : null;
      if (opts.requireDebt && (await this.accountService.lockBalance(manager, customerId)) <= 0) {
        throw new BadRequestException(NO_DEBT_MSG);
      }
      if (opts.link) {
        await this.accountService.lockBalance(manager, customerId);
        await opts.link.check(manager);
      }
      const payment = manager.create(Payment, {
        customerId,
        direction,
        amount: dto.amount,
        currency,
        exchangeRate,
        baseAmount,
        vatRate,
        ledgerAmount: vatRate ? ledgerAmount : null,
        method: dto.method,
        paymentDate: occurredAt,
        receivedById:
          dto.method === PaymentMethod.CASH ? dto.receivedById : undefined,
        bankAccountId:
          dto.method === PaymentMethod.BANK_TRANSFER
            ? dto.bankAccountId
            : undefined,
        cardBusinessName:
          dto.method === PaymentMethod.CARD ? dto.cardBusinessName : undefined,
        referenceNo: dto.referenceNo,
        note: dto.note,
        isDebtClose: closeDebt,
        balanceAfter: 0,
      });
      const saved = await manager.save(payment);

      // Tahsilat → CREDIT (borç azalır); sahibe ödeme → DEBIT (alacağı azalır).
      const movement = {
        customerId,
        amount: ledgerAmount,
        sourceType: LedgerSourceType.PAYMENT,
        sourceId: saved.id,
        description: this.describe(dto, direction, closeDebt) + vatNote(baseAmount, vatRate),
        occurredAt,
      };
      let balanceAfter =
        direction === PaymentDirection.INCOMING
          ? await this.accountService.applyCredit(manager, movement)
          : await this.accountService.applyDebit(manager, movement);

      // "Borç kapa": tahsilattan sonra kalan borç varsa kalan fark İNDİRİM olur.
      // İndirim hareketi ödemeye BAĞLANIR (sourceId) → ödeme silindiğinde
      // indirim de birlikte geri alınır, borç eski haline döner.
      if (closeDebt && direction === PaymentDirection.INCOMING) {
        const remaining = closing ?? roundMoney(balanceAfter);
        // Fazla ödeme + "borç kapat": alacak bakiyesi bırakılmaz, fark bir
        // düzeltme (borç) ile sıfırlanır. Ödemeye bağlıdır → silinince geri alınır.
        if (remaining < 0) {
          balanceAfter = await this.accountService.applyDebit(manager, {
            customerId,
            amount: -remaining,
            sourceType: LedgerSourceType.MANUAL_ADJUSTMENT,
            sourceId: saved.id,
            description: `${OVERPAY_DESC} — tahsilat ${roundMoney(ledgerAmount)}`,
            occurredAt,
          });
        }
        if (remaining > 0) {
          balanceAfter = await this.accountService.applyCredit(manager, {
            customerId,
            amount: remaining,
            sourceType: LedgerSourceType.DISCOUNT,
            sourceId: saved.id,
            description: `İndirim (borç kapatma — tahsilat ${roundMoney(ledgerAmount)})`,
            occurredAt,
          });
        }
      }

      saved.balanceAfter = balanceAfter;
      await manager.save(saved);
      await opts.link?.attach(manager, saved);

      return { payment: saved, currentBalance: balanceAfter };
    });

    // Commit sonrası bildirim olayı (rollback'te tetiklenmez).
    this.eventEmitter.emit('payment.received', {
      customerId,
      paymentId: result.payment.id,
      amount: result.payment.amount,
      baseAmount: result.payment.baseAmount,
      direction,
      balanceAfter: result.currentBalance,
    });

    return result;
  }

  /**
   * Müşterinin ödemeleri (yeni→eski). Yöntem ve tarih süzgeci sunucuda
   * uygulanır; `page`/`limit` verilirse sayfalı döner, verilmezse tüm liste.
   * Tarih sınırları Türkiye gününe göredir (`to` günün tamamını kapsar).
   */
  async list(
    customerId: string,
    query: QueryCustomerPaymentsDto = {},
  ): Promise<Payment[] | PaginatedResult<Payment>> {
    const where: FindOptionsWhere<Payment> = { customerId };
    if (query.method) where.method = query.method;
    const from = query.from ? trDayStartOf(query.from) : null;
    const to = query.to ? trDayEndOf(query.to) : null;
    if (from && to) where.paymentDate = Between(from, to);
    else if (from) where.paymentDate = MoreThanOrEqual(from);
    else if (to) where.paymentDate = LessThanOrEqual(to);

    if (query.page == null && query.limit == null) {
      return this.paymentsRepo.find({ where, order: { paymentDate: 'DESC' } });
    }
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const [items, total] = await this.paymentsRepo.findAndCount({
      where,
      // Aynı gündeki ödemeler sayfalar arasında kaymasın: ikincil sıra kimlik.
      order: { paymentDate: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return buildPaginatedResult(items, total, page, limit);
  }

  /**
   * Tahsil edilmemiş (settledAt NULL) NAKİT tahsilatları çalışan bazında özetler.
   * "Hangi çalışanın üzerinde ne kadar tahsil edilmemiş nakit var" görünümü (#4/#5).
   */
  async cashCollectionsByEmployee(): Promise<
    { employeeId: string; employeeName: string; count: number; total: number }[]
  > {
    const rows = await this.paymentsRepo
      .createQueryBuilder('p')
      .innerJoin('p.receivedBy', 'u')
      .select('u.id', 'employeeId')
      .addSelect('u.full_name', 'employeeName')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(p.amount), 0)', 'total')
      .where('p.method = :m', { m: PaymentMethod.CASH })
      .andWhere('p.direction = :d', { d: PaymentDirection.INCOMING })
      .andWhere('p.settled_at IS NULL')
      .groupBy('u.id')
      .addGroupBy('u.full_name')
      .orderBy('total', 'DESC')
      .getRawMany<{ employeeId: string; employeeName: string; count: string; total: string }>();
    return rows.map((r) => ({
      employeeId: r.employeeId,
      employeeName: r.employeeName,
      count: Number(r.count),
      total: Number(r.total),
    }));
  }

  /**
   * Bir çalışanın tahsil edilmemiş nakit tahsilatlarını "işletmeye teslim edildi"
   * (settledAt=now) olarak işaretler — böylece bir daha "bekleyen" listede çıkmaz.
   *
   * `seen` ekranda görülen tutardır: ekran açıkken çalışan yeni nakit aldıysa o para
   * teslim edilmiş sayılmaz; hiçbir şey kapatılmaz, güncel tutar bildirilir.
   */
  async settleEmployeeCash(
    receivedById: string,
    seen?: { count: number; total: number },
  ): Promise<{ settledCount: number; settledTotal: number }> {
    await this.assertShopStaff(receivedById);
    // Satırlar kilitlenerek okunur: iki kez basılınca aynı para iki kez "teslim alındı" deniyordu.
    return this.dataSource.transaction((manager) => this.settlePending(manager, receivedById, seen));
  }

  private async settlePending(
    manager: EntityManager,
    receivedById: string,
    seen?: { count: number; total: number },
  ): Promise<{ settledCount: number; settledTotal: number }> {
    const pending = await manager.find(Payment, {
      where: {
        receivedById,
        method: PaymentMethod.CASH,
        direction: PaymentDirection.INCOMING,
        settledAt: IsNull(),
      },
      order: { id: 'ASC' },
      lock: { mode: 'for_no_key_update' },
      loadEagerRelations: false,
    });
    const settledTotal = roundMoney(pending.reduce((s, p) => s + Number(p.amount), 0));
    if (seen && (seen.count !== pending.length || roundMoney(seen.total) !== settledTotal)) {
      throw new ConflictException(
        `Bu çalışanın üzerindeki nakit değişti: şimdi ${pending.length} tahsilat, ${settledTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺. Parayı yeniden sayıp tekrar deneyin.`,
      );
    }
    const now = new Date();
    for (const p of pending) p.settledAt = now;
    if (pending.length) await manager.save(pending);
    return { settledCount: pending.length, settledTotal };
  }

  /** Çapraz-müşteri ödeme sorgusu: çalışan / yöntem / tarih / tahsil durumu (#4). */
  async query(filters: {
    receivedById?: string;
    method?: PaymentMethod;
    from?: string;
    to?: string;
    settled?: boolean;
  }): Promise<Payment[]> {
    const qb = this.paymentsRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.receivedBy', 'receivedBy')
      .leftJoinAndSelect('p.bankAccount', 'bankAccount')
      .leftJoinAndSelect('p.customer', 'customer')
      // NOT: join + take birlikteyken TypeORM sayfalama için orderBy'ı seçili
      // ifadelerle eşler; bu yüzden ham DB sütunu ('p.payment_date') değil entity
      // property'si ('p.paymentDate') kullanılmalı, aksi halde 'databaseName' hatası.
      .orderBy('p.paymentDate', 'DESC')
      .take(200);
    if (filters.receivedById) {
      qb.andWhere('p.received_by_id = :rid', { rid: filters.receivedById });
    }
    if (filters.method) qb.andWhere('p.method = :m', { m: filters.method });
    if (filters.from) qb.andWhere('p.payment_date >= :from', { from: trDayStartOf(filters.from) });
    if (filters.to) qb.andWhere('p.payment_date <= :to', { to: trDayEndOf(filters.to) });
    if (filters.settled === true) qb.andWhere('p.settled_at IS NOT NULL');
    if (filters.settled === false) qb.andWhere('p.settled_at IS NULL');
    return qb.getMany();
  }

  /**
   * Yöntem bazlı zorunluluklar:
   *  - CASH          → receivedById zorunlu, bankAccountId yasak.
   *  - BANK_TRANSFER → bankAccountId zorunlu, receivedById yasak.
   * İlgili kayıtların gerçekten var olduğu da doğrulanır.
   */
  /**
   * Parayı teslim alan çalışan kayıtlı ve BU dükkânın personeli (ya da sistem
   * sahibi) olmalı: başka işletmenin kullanıcısı, kimliği bilinse bile bir
   * ödemeye bağlanamaz (ödeme listesi o kullanıcının adını taşır).
   */
  private async assertShopStaff(userId: string): Promise<void> {
    const user = await this.usersService.findOne(userId);
    if (!this.access) return;
    try {
      await this.access.resolve({ id: user.id, role: user.role }, ShopContext.requireShopId());
    } catch {
      throw new BadRequestException('Seçilen çalışan bu dükkânın personeli değil.');
    }
  }

  /** KDV'li seçeneği yalnız tahsilatta (para girişi) geçerlidir; 0/boş → KDV'siz (null). */
  private resolveVatRate(rate: number | null | undefined, direction: PaymentDirection): number | null {
    if (rate == null || Number(rate) <= 0) return null;
    if (direction !== PaymentDirection.INCOMING) {
      throw new BadRequestException("KDV'li seçeneği yalnız müşteriden tahsilatta kullanılabilir.");
    }
    return Number(rate);
  }

  private async validateMethod(dto: {
    method: PaymentMethod;
    receivedById?: string | null;
    bankAccountId?: string | null;
    cardBusinessName?: string | null;
  }): Promise<void> {
    if (dto.method === PaymentMethod.CASH) {
      if (!dto.receivedById) {
        throw new BadRequestException(
          'Nakit ödemede parayı teslim alan/veren çalışan (receivedById) zorunludur.',
        );
      }
      if (dto.bankAccountId) {
        throw new BadRequestException(
          'Nakit ödemede banka hesabı belirtilemez.',
        );
      }
      await this.assertShopStaff(dto.receivedById);
    } else if (dto.method === PaymentMethod.BANK_TRANSFER) {
      if (!dto.bankAccountId) {
        throw new BadRequestException(
          'Havale/EFT ödemesinde banka hesabı (bankAccountId) zorunludur.',
        );
      }
      if (dto.receivedById) {
        throw new BadRequestException(
          'Havale ödemesinde teslim alan çalışan belirtilemez.',
        );
      }
      await this.bankAccountsService.findOne(dto.bankAccountId);
    } else if (dto.method === PaymentMethod.CARD) {
      if (dto.receivedById || dto.bankAccountId) {
        throw new BadRequestException(
          'Kart ödemesinde çalışan veya banka hesabı belirtilemez.',
        );
      }
    }
  }

  private describe(
    dto: { method: PaymentMethod; cardBusinessName?: string; referenceNo?: string },
    direction: PaymentDirection,
    closeDebt = false,
  ): string {
    const kind = closeDebt
      ? 'tahsilat (borç kapatma)'
      : direction === PaymentDirection.INCOMING
        ? 'tahsilat'
        : 'sahibe ödeme';
    const channel =
      dto.method === PaymentMethod.CASH
        ? 'Nakit'
        : dto.method === PaymentMethod.CARD
          ? `Kart${dto.cardBusinessName ? ` (${dto.cardBusinessName})` : ''}`
          : 'Havale/EFT';
    return `${channel} ${kind}${dto.referenceNo ? ` (${dto.referenceNo})` : ''}`;
  }

  /**
   * Bir ödemeyi düzenler (Çalışan için yalnızca son {@link EDIT_WINDOW_DAYS}
   * gün içinde kaydedilmiş olanlar; Sahip için süre sınırı yok). Tutar/yöntem/
   * tarih/not değişebilir; bağlı cari hareketi de güncellenir ve yürüyen bakiye
   * yeniden hesaplanır.
   */
  async update(
    customerId: string,
    paymentId: string,
    dto: UpdatePaymentDto,
    actorRole?: string,
  ): Promise<PaymentResult> {
    const payment = await this.paymentsRepo.findOne({
      where: { id: paymentId, customerId },
    });
    if (!payment) throw new NotFoundException('Ödeme bulunamadı.');
    this.assertEditable(payment, actorRole);

    // Yeni değerleri hesapla (verilmeyen alanlar korunur).
    const method = dto.method ?? payment.method;
    const amount = dto.amount ?? Number(payment.amount);
    const occurredAt = dto.paymentDate
      ? new Date(dto.paymentDate)
      : payment.paymentDate;
    const currency = (dto.currency ?? payment.currency).toUpperCase();
    // Eski değer yalnız kendi yönteminde sürer: nakit → havale düzeltmesinde eski çalışan taşınmaz.
    const receivedById =
      dto.receivedById !== undefined
        ? dto.receivedById
        : method === PaymentMethod.CASH ? payment.receivedById : undefined;
    const bankAccountId =
      dto.bankAccountId !== undefined
        ? dto.bankAccountId
        : method === PaymentMethod.BANK_TRANSFER ? payment.bankAccountId : undefined;
    const cardBusinessName =
      dto.cardBusinessName !== undefined
        ? dto.cardBusinessName
        : method === PaymentMethod.CARD ? payment.cardBusinessName : undefined;

    await this.validateMethod({
      method,
      receivedById,
      bankAccountId,
      cardBusinessName,
    });

    const { amount: baseAmount, rate: exchangeRate } =
      await this.currencyService.convert(
        amount,
        currency,
        this.currencyService.baseCurrency,
        occurredAt,
      );

    const vatRate =
      dto.vatRate !== undefined
        ? this.resolveVatRate(dto.vatRate, payment.direction)
        : payment.vatRate != null
          ? Number(payment.vatRate)
          : null;
    const ledgerAmount = ledgerAmountOf(baseAmount, vatRate);

    const currentBalance = await this.dataSource.transaction(async (manager) => {
      // Önceki tutar, müşteri kilitliyken DEFTERDEN okunur: ödeme yukarıda kilitsiz okundu, bu arada
      // başka bir düzeltme yazılmış olabilir; eski tutara göre dengelemek bakiyeyi kaydırırdı.
      await this.accountService.lockBalance(manager, customerId);
      // Bu arada silindiyse `save` onu yeniden yazar, cari hareketi olmayan bir tahsilat doğardı.
      const stored = await manager.findOne(Payment, { where: { id: payment.id }, loadEagerRelations: false });
      if (!stored) throw new NotFoundException('Ödeme bulunamadı.');
      // Aşağıda bütün alanlar yazılır: yukarıdaki okumadan beri başka bir düzeltme yazıldıysa baştan, yeni hâliyle
      // hesaplanır (biri tutarı, öteki notu düzeltince birinin değişikliği kayboluyordu).
      if (stored.updatedAt?.getTime() !== payment.updatedAt?.getTime()) return null;
      const previousBase = Number(stored.baseAmount);
      const [entry] = await manager.getRepository(CustomerLedgerEntry).find({
        where: { sourceType: LedgerSourceType.PAYMENT, sourceId: payment.id },
      });
      const previousLedgerAmount = Number(entry?.amount ?? payment.ledgerAmount ?? payment.baseAmount);
      payment.method = method;
      payment.amount = amount;
      payment.currency = currency;
      payment.exchangeRate = exchangeRate;
      payment.baseAmount = baseAmount;
      payment.vatRate = vatRate;
      payment.ledgerAmount = vatRate ? ledgerAmount : null;
      payment.paymentDate = occurredAt;
      // Yüklü ilişki nesnesi kimlik sütununu ezer, `undefined` ise hiç yazılmaz: ilişki bırakılır, boş alan null gider.
      payment.receivedBy = undefined;
      payment.bankAccount = undefined;
      payment.receivedById = method === PaymentMethod.CASH ? receivedById ?? null : null;
      payment.bankAccountId = method === PaymentMethod.BANK_TRANSFER ? bankAccountId ?? null : null;
      payment.cardBusinessName = method === PaymentMethod.CARD ? cardBusinessName ?? null : null;
      if (dto.note !== undefined) payment.note = dto.note?.trim() || null;
      await manager.save(payment);

      // Bağlı cari hareketini de güncelle (tutar/tarih/açıklama).
      await this.accountService.updateBySource(
        manager,
        LedgerSourceType.PAYMENT,
        payment.id,
        {
          amount: ledgerAmount,
          occurredAt,
          description:
            this.describe(
              { method, cardBusinessName: cardBusinessName ?? undefined, referenceNo: payment.referenceNo },
              payment.direction,
              payment.isDebtClose,
            ) + vatNote(baseAmount, vatRate),
        },
      );

      // "Borç kapatma" ödemesinde tahsilat + indirim toplamı, kapatılan borca
      // eşitti. Tahsilat düzeltilince indirim de ters yönde dengelenir; aksi
      // halde aradaki fark defterden düşer (borç yanlış kapalı kalırdı).
      if (payment.isDebtClose) {
        await this.rebalanceDebtCloseDiscount(
          manager,
          payment.id,
          roundMoney(ledgerAmount - previousLedgerAmount),
          { occurredAt, paidBaseAmount: ledgerAmount, customerId },
        );
      }

      if (toKurus(baseAmount) !== toKurus(previousBase)) await adjustInstallment(manager, payment.id, baseAmount - previousBase, false);
      return this.accountService.recomputeBalances(manager, customerId);
    });
    if (currentBalance === null) return this.update(customerId, paymentId, dto, actorRole);

    const fresh = await this.paymentsRepo.findOne({ where: { id: paymentId } });
    return { payment: fresh ?? payment, currentBalance };
  }

  /**
   * Bir ödemeyi siler — yanlış girilen tahsilatı/ödemeyi GERİ ALMA yolu.
   * (Çalışan için yalnızca son {@link EDIT_WINDOW_DAYS} gün içinde kaydedilmiş
   * olanlar; Sahip için süre sınırı yok.)
   *
   * Ödemenin doğurduğu TÜM cari hareketleri birlikte silinir:
   *  - PAYMENT hareketi (tahsilat/ödeme),
   *  - "borç kapatma" akışında yazılmış, bu ödemeye bağlı İNDİRİM hareketi.
   * Ardından bakiye baştan hesaplanır → cari, ödeme öncesi haline döner.
   */
  async remove(
    customerId: string,
    paymentId: string,
    actorRole?: string,
  ): Promise<{ currentBalance: number }> {
    const payment = await this.paymentsRepo.findOne({
      where: { id: paymentId, customerId },
    });
    if (!payment) throw new NotFoundException('Ödeme bulunamadı.');
    this.assertEditable(payment, actorRole);

    const currentBalance = await this.dataSource.transaction(async (manager) => {
      await this.accountService.lockBalance(manager, customerId);
      // Tutar kilit altında okunur (bu arada düzeltilmiş ya da silinmiş olabilir).
      const stored = await manager.findOne(Payment, { where: { id: payment.id }, loadEagerRelations: false });
      if (stored) await adjustInstallment(manager, payment.id, -Number(stored.baseAmount), true);
      await this.accountService.removeBySource(
        manager,
        LedgerSourceType.PAYMENT,
        payment.id,
      );
      // Borç kapatma indirimi bu ödemeye bağlıysa o da geri alınır; aksi halde
      // tahsilat silinince borç geri gelmez, indirim borcu kapalı tutardı.
      await this.accountService.removeBySource(
        manager,
        LedgerSourceType.DISCOUNT,
        payment.id,
      );
      // Fazla ödeme sıfırlama düzeltmesi de (varsa) birlikte geri alınır.
      await this.accountService.removeBySource(
        manager,
        LedgerSourceType.MANUAL_ADJUSTMENT,
        payment.id,
      );
      await releaseBankMatch(manager, BankTxMatchType.PAYMENT, payment.id);
      await manager.delete(Payment, { id: payment.id });
      return this.accountService.recomputeBalances(manager, customerId);
    });

    return { currentBalance };
  }

  /**
   * Borç kapatma ödemesinde (tahsilat + kapatma farkı) toplamı sabittir.
   * Kapatma farkı iki yönlüdür: eksik ödemede İNDİRİM (alacak), fazla ödemede
   * FAZLA ÖDEME düzeltmesi (borç). Tahsilat {@link delta} kadar değişince net
   * fark ters yönde güncellenir; sıfırlanırsa bağlı hareketler kaldırılır.
   * Tutar değişmese de çağrılır: bağlı fark, tahsilatın yeni gününe taşınır.
   */
  private async rebalanceDebtCloseDiscount(
    manager: EntityManager,
    paymentId: string,
    delta: number,
    ctx: { occurredAt: Date; paidBaseAmount: number; customerId: string },
  ): Promise<void> {
    const repo = manager.getRepository(CustomerLedgerEntry);
    const discounts = await repo.find({
      where: { sourceType: LedgerSourceType.DISCOUNT, sourceId: paymentId },
    });
    const overpays = await repo.find({
      where: {
        sourceType: LedgerSourceType.MANUAL_ADJUSTMENT,
        sourceId: paymentId,
      },
    });
    const net =
      discounts.reduce((sum, d) => sum + Number(d.amount), 0) -
      overpays.reduce((sum, d) => sum + Number(d.amount), 0);
    const adjusted = roundMoney(net - delta);
    const paid = roundMoney(ctx.paidBaseAmount);

    const keepOne = async (
      list: CustomerLedgerEntry[],
      kind: 'credit' | 'debit',
      sourceType: LedgerSourceType,
      amount: number,
      description: string,
    ) => {
      if (!list.length) {
        const movement = {
          customerId: ctx.customerId,
          amount,
          sourceType,
          sourceId: paymentId,
          description,
          occurredAt: ctx.occurredAt,
        };
        if (kind === 'credit') await this.accountService.applyCredit(manager, movement);
        else await this.accountService.applyDebit(manager, movement);
        return;
      }
      const [kept, ...extras] = list;
      kept.amount = amount;
      kept.occurredAt = ctx.occurredAt;
      kept.description = description;
      await repo.save(kept);
      if (extras.length) await repo.remove(extras);
    };

    if (adjusted > 0) {
      if (overpays.length) await repo.remove(overpays);
      await keepOne(
        discounts,
        'credit',
        LedgerSourceType.DISCOUNT,
        adjusted,
        `İndirim (borç kapatma — tahsilat ${paid})`,
      );
    } else if (adjusted < 0) {
      if (discounts.length) await repo.remove(discounts);
      await keepOne(
        overpays,
        'debit',
        LedgerSourceType.MANUAL_ADJUSTMENT,
        -adjusted,
        `${OVERPAY_DESC} — tahsilat ${paid}`,
      );
    } else {
      if (discounts.length) await repo.remove(discounts);
      if (overpays.length) await repo.remove(overpays);
    }
  }

  private assertEditable(payment: Payment, actorRole?: string): void {
    if (isUnrestrictedActor(actorRole)) return;
    const ageMs = ShopContext.now().getTime() - new Date(payment.createdAt).getTime();
    const maxMs = EDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    if (ageMs > maxMs) {
      throw new ForbiddenException(
        `Yalnızca son ${EDIT_WINDOW_DAYS} gün içinde kaydedilmiş ödemeler düzenlenebilir/silinebilir. Daha eski kayıtlar için işletme yöneticisine başvurun.`,
      );
    }
  }

  /**
   * Uygulamanın bu güncellemesinden ÖNCE "borç kapatma" ile girilmiş ama gerçek
   * bir ödeme kaydı oluşturmamış cari hareketleri listeler. Bunlar; kaynağı
   * PAYMENT olan fakat bir Payment kaydına bağlı olmayan (source_id NULL) CREDIT
   * hareketleridir. Kullanıcı bunları teker teker gerçek ödemeye çevirebilir.
   */
  async listLegacyDebtClosings(): Promise<LegacyDebtClose[]> {
    const rows = await this.ledgerRepo
      .createQueryBuilder('e')
      .innerJoin('e.customer', 'c')
      .select('e.id', 'ledgerEntryId')
      .addSelect('e.customer_id', 'customerId')
      .addSelect('c.name', 'customerName')
      .addSelect('e.amount', 'amount')
      .addSelect('e.occurred_at', 'occurredAt')
      .addSelect('e.description', 'description')
      .where('e.source_type = :st', { st: LedgerSourceType.PAYMENT })
      .andWhere('e.entry_type = :et', { et: LedgerEntryType.CREDIT })
      .andWhere('e.source_id IS NULL')
      .orderBy('e.occurred_at', 'ASC')
      .getRawMany<{
        ledgerEntryId: string;
        customerId: string;
        customerName: string;
        amount: string;
        occurredAt: Date;
        description: string | null;
      }>();
    return rows.map((r) => ({
      ledgerEntryId: r.ledgerEntryId,
      customerId: r.customerId,
      customerName: r.customerName,
      amount: Number(r.amount),
      occurredAt: r.occurredAt,
      description: r.description,
    }));
  }

  /**
   * Eski bir "borç kapatma" cari hareketini gerçek bir ödemeye çevirir. Yeni bir
   * cari hareketi YARATMAZ; mevcut hareketi yeni Payment'e bağlar (source_id) →
   * bakiye değişmez. Ödemenin varsayılan tarihi hareketin tarihidir.
   */
  async convertLegacyDebtClose(
    ledgerEntryId: string,
    dto: ConvertLegacyDebtCloseDto,
  ): Promise<Payment> {
    const entry = await this.ledgerRepo.findOne({
      where: { id: ledgerEntryId },
    });
    if (
      !entry ||
      entry.sourceType !== LedgerSourceType.PAYMENT ||
      entry.sourceId != null
    ) {
      throw new NotFoundException(
        'Çevrilecek borç kapatma hareketi bulunamadı (zaten çevrilmiş olabilir).',
      );
    }

    await this.validateMethod({
      method: dto.method,
      receivedById: dto.receivedById,
      bankAccountId: dto.bankAccountId,
      cardBusinessName: dto.cardBusinessName,
    });

    const occurredAt = dto.paymentDate
      ? new Date(dto.paymentDate)
      : new Date(entry.occurredAt);
    const amount = Number(entry.amount);

    return this.dataSource.transaction(async (manager) => {
      // Kilit altında yeniden bakılır: çift basış aynı hareketten iki tahsilat açıyordu.
      await this.accountService.lockBalance(manager, entry.customerId);
      if (!(await manager.countBy(CustomerLedgerEntry, { id: entry.id, sourceId: IsNull() }))) {
        throw new ConflictException('Bu borç kapatma az önce tahsilata çevrildi.');
      }
      const payment = manager.create(Payment, {
        customerId: entry.customerId,
        direction: PaymentDirection.INCOMING,
        amount,
        currency: this.currencyService.baseCurrency,
        exchangeRate: 1,
        baseAmount: amount,
        method: dto.method,
        paymentDate: occurredAt,
        receivedById:
          dto.method === PaymentMethod.CASH ? dto.receivedById : undefined,
        bankAccountId:
          dto.method === PaymentMethod.BANK_TRANSFER
            ? dto.bankAccountId
            : undefined,
        cardBusinessName:
          dto.method === PaymentMethod.CARD ? dto.cardBusinessName : undefined,
        note: dto.note,
        isDebtClose: true,
        balanceAfter: Number(entry.balanceAfter),
      });
      const saved = await manager.save(payment);

      // Mevcut cari hareketini bu ödemeye bağla (bakiye değişmez).
      entry.sourceId = saved.id;
      entry.occurredAt = occurredAt;
      entry.description = this.describe(
        { method: dto.method, cardBusinessName: dto.cardBusinessName },
        PaymentDirection.INCOMING,
        true,
      );
      await manager.save(entry);

      return saved;
    });
  }
}
