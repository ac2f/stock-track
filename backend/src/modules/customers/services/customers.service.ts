import { CurrencyService } from '../../currency/currency.service';
import { foldedWords, phoneDigits, sqlFold, sqlPhoneDigits } from '../../../common/utils/search.util';
import { randomBytes } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Optional,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, Repository } from 'typeorm';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { LedgerEntryType } from '../../../common/enums/ledger-entry-type.enum';
import { UserRole } from '../../../common/enums/user-role.enum';
import { Balances, LEDGER_CURRENCY, addBalance, balanceValueSql, balancesOf, currencyOf, hasForeign } from '../../../common/money/currency';
import { roundMoney } from '../../../common/utils/area.util';
import { definedFields } from '../../../common/utils/defined-fields.util';
import { normalizePhone } from '../../../common/utils/phone.util';
import { filterFrom, filterTo, trDayEndOf, trDayStartOf } from '../../../common/utils/tr-day.util';
import {
  buildPaginatedResult,
  PaginatedResult,
} from '../../../common/dto/paginated-result';
import { ShopAccessService } from '../../shops/shop-access.service';
import { LimitsService } from '../../licensing/limits.service';
import { Customer } from '../entities/customer.entity';
import { CustomerLedgerEntry } from '../entities/customer-ledger-entry.entity';
import { Payment } from '../entities/payment.entity';
import { Cheque } from '../../fiscal/entities/cheque.entity';
import { InstallmentPlan } from '../../fiscal/entities/installment.entity';
import { StockLevel } from '../../materials/entities/stock-level.entity';
import { StockMovement } from '../../stock/entities/stock-movement.entity';
import { Sale } from '../../sales/entities/sale.entity';
import { Quote } from '../../quotes/entities/quote.entity';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { CreateCustomerDto } from '../dto/create-customer.dto';
import { UpdateCustomerDto } from '../dto/update-customer.dto';
import { QueryCustomerDto } from '../dto/query-customer.dto';
import { CreateLedgerEntryDto } from '../dto/create-ledger-entry.dto';
import { SettleDebtDto } from '../dto/apply-discount.dto';
import {
  CustomerStatement,
  QueryStatementDto,
  StatementScope,
} from '../dto/query-statement.dto';
import { closingDifference } from './debt-close';
import { CustomerAccountService } from './customer-account.service';
import { loadPendingJobs, pendingTotals } from './pending-jobs';
import { loadStatementDetails } from './statement-details';
import { buildDailyRows, buildStatementDays, maskDetails, maskEntryText, StatementEntryDetail } from './statement-view';
import {
  EDIT_WINDOW_DAYS,
  isUnrestrictedActor,
  PaymentsService,
  NO_DEBT_MSG,
} from './payments.service';
import { eraseCustomerTraces } from './customer-traces';
import { ShopContext } from '../../../common/shop/shop-context';

/**
 * Ekstreden doğrudan geri alınabilen (silinebilen) hareket kaynakları.
 * Diğerleri (açılış/işleme/satış) kendi kaydından doğar; ekstreden silinmeleri
 * kaynak kayıtla defterin ayrışmasına yol açardı → ilgili kayıt silinmelidir.
 */
const REVERSIBLE_SOURCES: readonly LedgerSourceType[] = [
  LedgerSourceType.PAYMENT,
  LedgerSourceType.DISCOUNT,
  LedgerSourceType.MANUAL_ADJUSTMENT,
];

/** Anonimleştirilmiş müşterinin görünen adı (kimlikten türetilir; kişiyi ele vermez). */
export function anonymizedName(id: string): string {
  return `Silinmiş müşteri #${id.slice(0, 8)}`;
}

@Injectable()
export class CustomersService {
  constructor(
    @InjectRepository(Customer)
    private readonly customersRepo: Repository<Customer>,
    @InjectRepository(CustomerLedgerEntry)
    private readonly ledgerRepo: Repository<CustomerLedgerEntry>,
    private readonly accountService: CustomerAccountService,
    private readonly paymentsService: PaymentsService,
    private readonly dataSource: DataSource,
    @Optional() private readonly access?: ShopAccessService,
    @Optional() private readonly limits?: LimitsService,
    @Optional() private readonly currency?: CurrencyService,
  ) {}

  /** Gelişmiş mali özellikler kapalıyken kredi limiti alanı yok sayılır (docs/MALI.md). */
  private async creditLimitAllowed(): Promise<boolean> {
    return this.access ? this.access.advancedFinanceOf(ShopContext.requireShopId()) : true;
  }

  /**
   * Müşteri oluşturur. Açılış borcu verilmişse, deftere OPENING (DEBIT)
   * hareketi olarak işlenir → current_balance tutarlı başlar.
   */
  async create(dto: CreateCustomerDto): Promise<Customer> {
    // İşlemden önce okunur: içeride ikinci bağlantı istenirse, limit kilidini bekleyenler havuzu doldurunca herkes takılıyordu.
    const creditLimitAllowed = await this.creditLimitAllowed();
    return this.dataSource.transaction(async (manager) => {
      // Cari müşteri limiti (ana dükkân kilitlenir, sayım bu işlemde).
      await this.limits?.assertCanAdd(ShopContext.requireShopId(), 'customer', 1, manager);
      const customer = manager.create(Customer, {
        name: dto.name,
        companyName: dto.companyName,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        taxNumber: dto.taxNumber,
        paymentTermDays: dto.paymentTermDays ?? null,
        notifyEmail: dto.notifyEmail ?? true,
        notifyWhatsapp: dto.notifyWhatsapp ?? true,
        creditLimit: creditLimitAllowed ? (dto.creditLimit ?? null) : null,
        telegramChatId: dto.telegramChatId,
        segment: dto.segment ?? null,
        discountPercent: dto.discountPercent ?? null,
        openingBalance: dto.openingBalance ?? 0,
        currentBalance: 0,
      });
      const saved = await manager.save(customer);

      if (dto.openingBalance && dto.openingBalance > 0) {
        await this.accountService.applyDebit(manager, {
          customerId: saved.id,
          amount: dto.openingBalance,
          sourceType: LedgerSourceType.OPENING,
          description: 'Açılış bakiyesi',
        });
      } else if (dto.openingBalance && dto.openingBalance < 0) {
        // Eksi açılış: müşteri alacaklı başlar (eskiden kaydediliyor ama bakiyeye hiç yansımıyordu).
        await this.accountService.applyCredit(manager, {
          customerId: saved.id,
          amount: -dto.openingBalance,
          sourceType: LedgerSourceType.OPENING,
          description: 'Açılış bakiyesi (müşteri alacaklı)',
        });
      }
      return manager.findOneOrFail(Customer, { where: { id: saved.id } });
    });
  }

  /**
   * Gelişmiş filtreleme: serbest arama (ad/firma/telefon), borç durumu,
   * minimum borç ve sıralama (ad / bakiye / son hareket).
   */
  async findAll(query: QueryCustomerDto): Promise<PaginatedResult<Customer>> {
    const qb = this.customersRepo.createQueryBuilder('customer');
    // Birden çok birimde borcu olan carinin değeri: güncel kurla hesap birimindeki toplam.
    const value = balanceValueSql('customer', (await this.currency?.rates()) ?? {});

    // Her sözcük ad, firma ya da telefonda geçmeli (Türkçe harf fark etmez,
    // sözcük sırası önemsiz: "ozturk reklam", "reklam ali").
    foldedWords(query.search).forEach((word, i) => {
      qb.andWhere(
        new Brackets((w) => {
          for (const col of ['customer.name', 'customer.company_name', 'customer.phone']) {
            w.orWhere(`${sqlFold(col)} LIKE :cs${i}`, { [`cs${i}`]: `%${word}%` });
          }
          const digits = phoneDigits(word);
          if (digits) w.orWhere(`${sqlPhoneDigits('customer.phone')} LIKE :cp${i}`, { [`cp${i}`]: `%${digits}%` });
        }),
      );
    });
    if (query.status) qb.andWhere('customer.is_active = :act', { act: query.status === 'active' });
    if (query.hasDebt) {
      qb.andWhere(`${value} > 0`);
    }
    if (query.minDebt != null) {
      qb.andWhere(`${value} >= :minDebt`, {
        minDebt: query.minDebt,
      });
    }
    if (query.from) {
      qb.andWhere('customer.created_at >= :from', { from: filterFrom(query.from) });
    }
    if (query.to) {
      qb.andWhere('customer.created_at <= :to', { to: filterTo(query.to) });
    }

    switch (query.sort) {
      case 'balance':
        // Takma adlı seçim: TypeORM sayfalarken hesaplanan ifadeyi sıralamada adıyla arar.
        qb.addSelect(value, 'balance_value').orderBy('balance_value', 'DESC');
        break;
      case 'recent':
        qb.orderBy('customer.updated_at', 'DESC');
        break;
      default:
        qb.orderBy('customer.name', 'ASC');
    }
    // Bakiyesi (ya da adı) eşit cariler sayfalar arasında kaymasın: bazıları iki kez görünüyor, bazıları hiç görünmüyordu.
    if (query.sort === 'balance') qb.addOrderBy('customer.name', 'ASC');
    qb.addOrderBy('customer.id', 'ASC');

    qb.skip(query.skip).take(query.limit);
    const [items, total] = await qb.getManyAndCount();
    const pending = await pendingTotals(this.dataSource.manager, ShopContext.requireShopId(), items.map((c) => c.id));
    const shown = items.map((c) => Object.assign(c, { pendingJobsTotal: pending.get(c.id)?.[LEDGER_CURRENCY] ?? 0, pendingTotals: pending.get(c.id) ?? {} }));
    return buildPaginatedResult(shown, total, query.page, query.limit);
  }

  async findOne(id: string): Promise<Customer> {
    // Kimlik boşsa TypeORM koşulu yok sayar ve ilk müşteriyi döndürürdü.
    const customer = id ? await this.customersRepo.findOne({ where: { id } }) : null;
    if (!customer) {
      throw new NotFoundException('Müşteri bulunamadı.');
    }
    return customer;
  }

  async update(id: string, dto: UpdateCustomerDto): Promise<Customer> {
    await this.findOne(id); // yoksa 404
    const { creditLimit, ...rest } = dto;
    // Yalnız gelen alanlar yazılır: bakiye bu arada değişmiş olabilir (bkz. definedFields).
    const patch: Partial<Customer> = definedFields(rest) as Partial<Customer>;
    if ('phone' in patch) patch.phoneNormalized = normalizePhone(patch.phone);
    if (creditLimit !== undefined && (await this.creditLimitAllowed())) patch.creditLimit = creditLimit;
    if (Object.keys(patch).length) await this.customersRepo.update(id, patch);
    return this.findOne(id);
  }

  /** Pasife alma / yeniden açma: kayıtları ve bakiyesi durur, seçim listelerinden ve cari müşteri limitinden çıkar. */
  async setActive(id: string, isActive: boolean): Promise<Customer> {
    const customer = await this.findOne(id);
    if (customer.anonymizedAt) throw new BadRequestException('Bilgileri silinmiş müşteri yeniden açılamaz.');
    if (customer.isActive !== isActive) {
      await this.dataSource.transaction(async (manager) => {
        if (isActive) await this.limits?.assertCanAdd(ShopContext.requireShopId(), 'customer', 1, manager);
        await manager.update(Customer, { id }, { isActive });
      });
    }
    return this.findOne(id);
  }

  /**
   * Müşteri silme (docs/UYUM.md). MALİ KAYITLAR SİLİNMEZ: satış, tahsilat, cari
   * hareket, teklif, iş, emanet malzeme, çek ya da taksit kaydı olan müşteri ANONİMLEŞTİRİLİR (kişisel
   * bilgiler temizlenir, tutarlar ve defter kalır; vergi/ticari kayıt saklama
   * yükümlülüğü). Hiç hareketi olmayan müşteri gerçekten silinir.
   */
  async remove(id: string): Promise<{ mode: 'deleted' | 'anonymized' }> {
    const customer = await this.findOne(id); // yoksa 404
    return this.dataSource.transaction(async (manager) => {
      await this.revokeAccountLinks(manager, id);
      await eraseCustomerTraces(manager, id, customer, anonymizedName(id));
      if (await this.hasFinancialRecords(manager, id)) {
        await this.anonymizeIn(manager, id);
        return { mode: 'anonymized' as const };
      }
      await manager.delete(Customer, { id });
      return { mode: 'deleted' as const };
    });
  }

  /** KVKK silme/unutulma talebi: hareketi olsun olmasın kişisel bilgileri siler, kaydı arşivler. */
  async anonymize(id: string): Promise<Customer> {
    const customer = await this.findOne(id);
    return this.dataSource.transaction(async (manager) => {
      await this.revokeAccountLinks(manager, id);
      await eraseCustomerTraces(manager, id, customer, anonymizedName(id));
      await this.anonymizeIn(manager, id);
      return manager.findOneOrFail(Customer, { where: { id } });
    });
  }

  /** Müşteriye bağlı mali/ticari kayıt (defter, tahsilat, satış, teklif, iş, emanet, çek, taksit) var mı? */
  private async hasFinancialRecords(manager: EntityManager, id: string): Promise<boolean> {
    const counts = await Promise.all([
      manager.count(CustomerLedgerEntry, { where: { customerId: id }, withDeleted: true }),
      manager.count(Payment, { where: { customerId: id }, withDeleted: true }),
      manager.count(Sale, { where: [{ buyerCustomerId: id }, { ownerCustomerId: id }], withDeleted: true }),
      manager.count(Quote, { where: [{ buyerCustomerId: id }, { ownerCustomerId: id }], withDeleted: true }),
      manager.count(ProcessingJob, { where: { customerId: id }, withDeleted: true }),
      // Emanet malzemesi, çeki ya da taksidi olan cari de silinmez (silinirse malzeme sahipsiz, çek kaydı yok olur).
      manager.count(StockLevel, { where: { ownerCustomerId: id }, withDeleted: true }),
      manager.count(StockMovement, { where: { ownerCustomerId: id }, withDeleted: true }),
      manager.count(Cheque, { where: { customerId: id }, withDeleted: true }),
      manager.count(InstallmentPlan, { where: { customerId: id }, withDeleted: true }),
    ]);
    return counts.some((n) => n > 0);
  }

  /** Silinen/anonimleşen carinin müşteri hesabı bağı ve açık daveti kapanır: panelde ölü bir "Bağlı" kaydı kalıyordu. */
  private async revokeAccountLinks(manager: EntityManager, id: string): Promise<void> {
    await manager.query(
      `UPDATE customer_account_links SET status = 'revoked', revoked_by = 'shop', invite_code_hash = NULL, updated_at = now()
        WHERE customer_id = $1 AND status IN ('active', 'invited') AND deleted_at IS NULL`,
      [id],
    );
  }

  private async anonymizeIn(manager: EntityManager, id: string): Promise<void> {
    // Teklif taleplerinde müşterinin ad, telefon, e-posta ve vergi no kopyası durur; onlar da temizlenir.
    await manager.query(
      `UPDATE quote_requests SET contact_name = $2, contact_phone = '', contact_email = '', company_name = NULL,
              tax_id = NULL, tax_office = NULL, updated_at = now()
        WHERE customer_id = $1`,
      [id, anonymizedName(id)],
    );
    await manager.update(Customer, { id }, {
      name: anonymizedName(id),
      companyName: null as never,
      phone: null as never,
      phoneNormalized: null,
      email: null as never,
      address: null as never,
      taxNumber: null as never,
      telegramChatId: null as never,
      portalToken: null,
      isActive: false,
      anonymizedAt: ShopContext.now(),
    });
  }

  /** Cari defter dökümü (tüm hareketler, kronolojik). */
  async getLedger(id: string) {
    await this.findOne(id);
    return this.accountService.listLedger(id);
  }

  /**
   * Cari ekstresini bir DÖNEM için hazırlar.
   *
   * Varsayılan dönem: borcun en son kapandığı andan bugüne. "Borcun kapandığı
   * an", yürüyen bakiyenin en son SIFIRA indiği harekettir — borç ister
   * tahsilatla ister indirimle kapatılmış olsun fark etmez. Böylece ekstre
   * çıktısı kapanmış geçmişi tekrarlamaz, yalnızca güncel borcun nasıl
   * biriktiğini gösterir.
   *
   * `from`/`to` verilirse o aralık kullanılır (kapanmadan öncesi de görülebilir);
   * `scope=all` ile tüm geçmiş listelenir. Pencerenin başındaki bakiye DEVİR
   * olarak döner → ekstre her durumda kendi içinde tutarlıdır.
   */
  async getStatement(
    id: string,
    query: QueryStatementDto = {},
  ): Promise<CustomerStatement> {
    await this.findOne(id);
    const all = await this.accountService.listLedger(id);

    // Gün sınırları Türkiye saatine göre; bitiş günü tamamıyla dahildir.
    const fromDate = query.from ? trDayStartOf(query.from) : null;
    const toDate = query.to ? trDayEndOf(query.to) : null;

    // Bakiyenin en son sıfırlandığı hareket = en son borç kapatma. Bitiş günü verildiyse o günden sonraki kapatma
    // sayılmaz: "15 Ağustos'a kadar" istenince, eylülde kapanan borç ekstreyi boşaltıyordu.
    // Birden çok birim varsa hepsinin birlikte sıfır olduğu an aranır.
    let settledIndex = -1;
    /** Hareketten sonra bütün birimlerdeki bakiye. */
    const after: Balances[] = [];
    all.forEach((entry, i) => {
      const cur = currencyOf(entry.currency);
      after.push(addBalance({ ...after[i - 1], [cur]: 0 }, cur, Number(entry.balanceAfter)));
      if (toDate && new Date(entry.occurredAt) > toDate) return;
      if (!Object.keys(after[i]).length) settledIndex = i;
    });
    const lastSettledAt =
      settledIndex >= 0 ? new Date(all[settledIndex].occurredAt) : null;

    let startIndex = 0;
    let scope: StatementScope;
    if (fromDate) {
      scope = 'custom';
      startIndex = all.findIndex((e) => new Date(e.occurredAt) >= fromDate);
      if (startIndex < 0) startIndex = all.length;
    } else if (query.scope !== 'all' && settledIndex >= 0) {
      scope = 'since-settlement';
      startIndex = settledIndex + 1;
    } else {
      scope = 'all';
    }

    let endIndex = all.length;
    if (toDate) {
      const firstAfter = all.findIndex((e) => new Date(e.occurredAt) > toDate);
      if (firstAfter >= 0) endIndex = firstAfter;
      if (endIndex < startIndex) endIndex = startIndex;
    }

    const entries = all.slice(startIndex, endIndex);
    const opening = after[startIndex - 1] ?? {};
    const closing = entries.length ? after[endIndex - 1] : opening;
    // Kalem ayrıntıları ve gruplu görünüm; çözülemezse ekstre yine düz listelenir.
    let details: Record<string, StatementEntryDetail> = {};
    try {
      details = await loadStatementDetails(
        this.dataSource.manager,
        entries,
        (e) => (e as CustomerLedgerEntry).sourceId,
      );
    } catch {
      details = {};
    }
    const detail = query.detail ?? 'full';
    details = maskDetails(details, detail);
    const shown =
      detail === 'full'
        ? entries
        : entries.map((e) => ({ ...e, description: maskEntryText(e.sourceType, e.description, detail) ?? undefined }) as CustomerLedgerEntry);

    const pending = query.pending === 'hide' ? { rows: [], total: 0, totals: {} } : await loadPendingJobs(this.dataSource.manager, id, detail);

    return {
      entries: shown,
      opening,
      closing,
      total: (await this.currency?.balanceTotal(closing)) ?? null,
      foreign: hasForeign([...entries.map((e) => currencyOf(e.currency)), ...Object.keys(opening), ...Object.keys(pending.totals)]),
      openingBalance: opening[LEDGER_CURRENCY] ?? 0,
      closingBalance: closing[LEDGER_CURRENCY] ?? 0,
      lastSettledAt: lastSettledAt ? lastSettledAt.toISOString() : null,
      from: entries.length ? new Date(entries[0].occurredAt).toISOString() : null,
      to: toDate ? toDate.toISOString() : null,
      scope,
      hasEarlier: startIndex > 0,
      totalCount: all.length,
      details,
      days: buildStatementDays(shown, details, opening),
      daily: buildDailyRows(shown),
      detail,
      pending,
    };
  }

  /**
   * Cariye elle (geçmiş tarihli olabilir) borç/alacak hareketi ekler (#8b).
   * Toplam bakiye her zaman doğru güncellenir; ekstre, occurredAt'e göre
   * kronolojik gösterilip yürüyen bakiye yeniden hesaplanır.
   */
  async addLedgerEntry(id: string, dto: CreateLedgerEntryDto): Promise<Customer> {
    await this.findOne(id);
    return this.dataSource.transaction(async (manager) => {
      const movement = {
        customerId: id,
        amount: dto.amount,
        currency: dto.currency,
        sourceType: LedgerSourceType.MANUAL_ADJUSTMENT,
        description: dto.description ?? 'Manuel hareket',
        occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : ShopContext.now(),
      };
      if (dto.entryType === LedgerEntryType.DEBIT) {
        await this.accountService.applyDebit(manager, movement);
      } else {
        await this.accountService.applyCredit(manager, movement);
      }
      return manager.findOneOrFail(Customer, { where: { id } });
    });
  }

  /**
   * Yanlışlıkla girilmiş bir cari hareketini GERİ ALIR (siler) ve bakiyeyi
   * baştan hesaplar. Ekstredeki "Geri al" düğmesinin karşılığıdır.
   *
   * Kurallar:
   *  - Yalnızca elle girilen hareketler geri alınabilir: ödeme/tahsilat,
   *    indirim (borç kapatma) ve manuel düzeltme. Açılış/işleme/satış
   *    hareketleri kendi kaydından doğar; kaynak kayıt silinmelidir.
   *  - Hareket gerçek bir ödemeye bağlıysa (source_id) ödemenin KENDİSİ silinir
   *    → ödeme geçmişinde de kalmaz, borç kapatma indirimi varsa o da geri alınır.
   *  - Manuel düzeltmeyi yalnızca işletme yöneticisi geri alabilir.
   *  - Çalışan yalnızca son {@link EDIT_WINDOW_DAYS} gün içindeki hareketleri
   *    geri alabilir; Sahip için süre sınırı yoktur.
   */
  async removeLedgerEntry(
    customerId: string,
    entryId: string,
    actorRole?: string,
  ): Promise<{ currentBalance: number }> {
    await this.findOne(customerId);
    const entry = await this.ledgerRepo.findOne({
      where: { id: entryId, customerId },
    });
    if (!entry) {
      throw new NotFoundException('Cari hareketi bulunamadı.');
    }

    if (!REVERSIBLE_SOURCES.includes(entry.sourceType)) {
      throw new BadRequestException(
        'Bu hareket bir işleme/satış/açılış kaydından doğduğu için ekstreden silinemez. İlgili kaydı (işleme, satış vb.) silin.',
      );
    }
    if (
      entry.sourceType === LedgerSourceType.MANUAL_ADJUSTMENT &&
      actorRole !== UserRole.OWNER
    ) {
      throw new ForbiddenException(
        'Elle girilen cari hareketini yalnızca işletme yöneticisi geri alabilir.',
      );
    }
    if (!isUnrestrictedActor(actorRole)) {
      const ageMs = ShopContext.now().getTime() - new Date(entry.createdAt).getTime();
      if (ageMs > EDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
        throw new ForbiddenException(
          `Yalnızca son ${EDIT_WINDOW_DAYS} gün içinde girilmiş hareketler geri alınabilir. Daha eski kayıtlar için işletme yöneticisine başvurun.`,
        );
      }
    }

    // Gerçek bir ödemeye bağlı hareket → ödemeyi sil (bağlı indirim dahil).
    if (entry.sourceType === LedgerSourceType.PAYMENT && entry.sourceId) {
      // Çek/senet hareketi de "ödeme" kaynaklıdır ama tahsilat kaydı yoktur: evrak kendi sayfasından yönetilir.
      const cheque = await this.dataSource.manager.findOne(Cheque, {
        where: { id: entry.sourceId, customerId },
        loadEagerRelations: false,
      });
      if (cheque) {
        const name = `${cheque.kind === 'cheque' ? 'çek' : 'senet'} (No ${cheque.serialNo})`;
        throw new BadRequestException(
          cheque.status === 'in_portfolio'
            ? `Bu hareket portföydeki bir evraktan doğdu: ${name}. Geri almak için evrakı Çek/Senet sayfasından silin.`
            : `Bu hareket işlem görmüş bir evraktan doğdu: ${name}. Tahsil, ciro veya karşılıksız işlenen evrakın hareketi ekstreden silinemez.`,
        );
      }
      return this.paymentsService.remove(customerId, entry.sourceId, actorRole);
    }

    // Serbest hareket (indirim / manuel / eski borç kapatma) → yalnızca bu satır.
    const currentBalance = await this.dataSource.transaction(async (manager) => {
      await this.accountService.lockBalance(manager, customerId);
      await manager.delete(CustomerLedgerEntry, { id: entry.id });
      // Kapatma farkı elle geri alındı → ödeme artık borç kapatma değildir; tutarı sonradan
      // düzeltilince fark yeniden "indirim/fazla ödeme" ile yutulmaz, cariye yansır.
      if (entry.sourceId) {
        await manager.update(Payment, { id: entry.sourceId, customerId }, { isDebtClose: false });
      }
      return this.accountService.recomputeBalances(manager, customerId);
    });
    return { currentBalance };
  }

  /**
   * Cariye indirim (borç kapatma/yuvarlama) işler — CREDIT, kaynak DISCOUNT.
   * Ekstrede "İndirim" olarak ayrı görünür; son ödemeden sonraki sorgularda da yer alır.
   */
  async applyDiscount(
    id: string,
    dto: { amount: number; currency?: string; expectedBalance?: number; description?: string; occurredAt?: string },
  ): Promise<Customer> {
    await this.findOne(id);
    const amount = roundMoney(dto.amount);
    return this.dataSource.transaction(async (manager) => {
      const currency = currencyOf(dto.currency);
      const debt = (await this.accountService.lockBalances(manager, id))[currency] ?? 0;
      if (debt <= 0) throw new BadRequestException('Müşterinin borcu yok; indirim yapılamaz.');
      closingDifference(debt, amount, dto.expectedBalance); // bakiye değiştiyse 409
      if (amount > debt) throw new BadRequestException('İndirim müşterinin borcundan fazla olamaz.');
      await this.accountService.applyCredit(manager, {
        customerId: id,
        amount,
        currency,
        sourceType: LedgerSourceType.DISCOUNT,
        description: dto.description?.trim() || 'İndirim',
        occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : ShopContext.now(),
      });
      return manager.findOneOrFail(Customer, { where: { id } });
    });
  }

  /**
   * #5 Borcu kapatma. Tahsil edilen tutar (varsa) GERÇEK bir ödeme kaydı olarak
   * (ödeme geçmişinde görünür) ve kalan fark İNDİRİM olarak işlenir; borç kapanır.
   *  - paidAmount = 0 → hiç para alınmadan borç kapatma: tamamı indirim (ödeme yok).
   *  - paidAmount > 0 → yöntem (nakit/havale/kart) zorunlu; gerçek ödeme oluşturulur,
   *    kalan fark aynı işlemde indirim yazılır (PaymentsService içinde).
   * İkisi de ekstrede ayrı satır olarak görünür.
   */
  async settleDebt(id: string, dto: SettleDebtDto): Promise<Customer> {
    const customer = await this.findOne(id);
    if (!Object.values(balancesOf(customer)).some((v) => v > 0)) {
      throw new BadRequestException(NO_DEBT_MSG);
    }
    // Fazla tutar da tam kaydedilir; fark ödeme akışında 0 TL’ye sıfırlanır.
    const paid = Math.max(0, dto.paidAmount);

    if (paid > 0) {
      if (!dto.method) {
        throw new BadRequestException(
          'Tahsilat girildiğinde ödeme yöntemi (nakit/havale/kart) zorunludur.',
        );
      }
      // Gerçek ödeme + kalan farkın indirimi tek transaction'da (closeDebt=true).
      await this.paymentsService.create(id, {
        amount: paid,
        currency: dto.currency,
        allocations: dto.allocations,
        expectedOther: dto.expectedOther,
        vatRate: dto.vatRate,
        method: dto.method,
        receivedById: dto.receivedById,
        bankAccountId: dto.bankAccountId,
        cardBusinessName: dto.cardBusinessName,
        paymentDate: dto.paymentDate,
        note: dto.note,
        closeDebt: true,
        expectedBalance: dto.expectedBalance,
        collectedOffline: dto.collectedOffline,
      }, { requireDebt: true });
      return this.findOne(id);
    }

    // Hiç para almadan borç kapatma: güncel borcun tamamı indirim.
    return this.dataSource.transaction(async (manager) => {
      // Tutar kilit altında okunur: aynı anda gelen ikinci kapatma borcu iki kez silip alacak doğurmasın.
      const debts = Object.entries(await this.accountService.lockBalances(manager, id)).filter(([, v]) => v > 0);
      if (!debts.length) throw new BadRequestException(NO_DEBT_MSG);
      for (const [currency, debt] of debts) {
        const seen = currency === LEDGER_CURRENCY ? dto.expectedBalance : dto.expectedOther ? (dto.expectedOther[currency] ?? 0) : undefined;
        const amount = closingDifference(debt, 0, seen, dto.collectedOffline) ?? debt;
        if (!(amount > 0)) continue;
        await this.accountService.applyCredit(manager, {
          customerId: id,
          amount,
          currency,
          sourceType: LedgerSourceType.DISCOUNT,
          description: dto.note?.trim() || 'İndirim (borç kapatma — para alınmadan)',
          occurredAt: dto.paymentDate ? new Date(dto.paymentDate) : ShopContext.now(),
        });
      }
      return manager.findOneOrFail(Customer, { where: { id } });
    });
  }

  /** Müşteri portalı için yeni bir salt-okunur erişim token'ı üretir (varsa yeniler). */
  async issuePortalToken(id: string): Promise<string> {
    const customer = await this.findOne(id);
    // Yerel sunucuda üretilip müşteriye gönderilen bağlantı, işlem merkeze aktarılınca da aynı kalır.
    const [kept] = ShopContext.takeKept('customers.portal_token', 1);
    const usable =
      !!kept &&
      /^[a-f0-9]{48}$/.test(kept) &&
      !(await ShopContext.unscoped(() => this.customersRepo.exist({ where: { portalToken: kept }, withDeleted: true })));
    const token = usable ? kept : randomBytes(24).toString('hex');
    ShopContext.noteKept('customers.portal_token', [token]);
    // Sütun varsayılan seçimde yok (select: false) → doğrudan yazılır.
    await this.customersRepo.update(customer.id, { portalToken: token });
    return token;
  }

  /** Portal erişimini iptal eder. */
  async revokePortalToken(id: string): Promise<void> {
    const customer = await this.findOne(id);
    await this.customersRepo.update(customer.id, { portalToken: null });
  }

  /** Portal token'ı ile müşteriyi bulur (public portal uçları için). */
  findByPortalToken(token: string): Promise<Customer | null> {
    return this.customersRepo.findOne({ where: { portalToken: token } });
  }
}
