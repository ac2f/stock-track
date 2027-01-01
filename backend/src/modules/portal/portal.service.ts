import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from '../customers/entities/customer.entity';
import { Sale } from '../sales/entities/sale.entity';
import { ProcessingJob } from '../processing/entities/processing-job.entity';
import { CustomersService } from '../customers/services/customers.service';
import { maskEntryText } from '../customers/services/statement-view';
import { loadPendingJobs, publicPending } from '../customers/services/pending-jobs';
import { CustomerAccountService } from '../customers/services/customer-account.service';
import { SettingsService } from '../settings/settings.service';
import { balancesOf, currencyOf } from '../../common/money/currency';
import { CurrencyService } from '../currency/currency.service';
import { ShopContext } from '../../common/shop/shop-context';
import { CustomerScope, FieldCustomerService, ProofDecision } from '../field/services/field-customer.service';

/**
 * Müşteri self-servis portalı — salt-okunur, token doğrulamalı.
 * Müşteri kendi bakiyesini, son hareketlerini ve belgelerini görür; giriş yok.
 */
@Injectable()
export class PortalService {
  private readonly baseCurrency: string;

  constructor(
    @InjectRepository(Sale)
    private readonly salesRepo: Repository<Sale>,
    @InjectRepository(ProcessingJob)
    private readonly jobsRepo: Repository<ProcessingJob>,
    private readonly customersService: CustomersService,
    private readonly accountService: CustomerAccountService,
    private readonly settingsService: SettingsService,
    private readonly field: FieldCustomerService,
    private readonly currency: CurrencyService,
    configService: ConfigService,
  ) {
    this.baseCurrency =
      configService.get<string>('currency.base') ??
      configService.get<string>('business.defaultCurrency') ??
      'TRY';
  }

  async summary(token: string) {
    const customer = await this.resolve(token);
    // Portal başlığında "StockTrack" yerine ayarlardaki işletme adı görünsün.
    const business = await this.settingsService.getBusiness();
    return {
      businessName: business.name,
      name: customer.name,
      companyName: customer.companyName ?? null,
      currentBalance: Number(customer.currentBalance),
      currency: this.baseCurrency,
      balances: balancesOf(customer),
      total: await this.currency.balanceTotal(balancesOf(customer)),
    };
  }

  async ledger(token: string) {
    const customer = await this.resolve(token);
    const entries = await this.accountService.listLedger(customer.id);
    const detail = (await this.settingsService.getDisplay()).statementDetail;
    // Defter kronolojiktir (eskiden yeniye); son 50 hareketi sırasını bozmadan al.
    return entries.slice(-50).map((e) => ({
      date: e.occurredAt,
      type: e.entryType,
      sourceType: e.sourceType,
      amount: Number(e.amount),
      balanceAfter: Number(e.balanceAfter),
      currency: currencyOf(e.currency),
      description: maskEntryText(e.sourceType, e.description, detail),
    }));
  }

  /** Bekleyen işler: borcu iş bitince yazılacak (bakiyeye girmez). */
  async pending(token: string) {
    const customer = await this.resolve(token);
    const detail = (await this.settingsService.getDisplay()).statementDetail;
    return publicPending(await loadPendingJobs(this.jobsRepo.manager, customer.id, detail));
  }

  async documents(token: string) {
    const customer = await this.resolve(token);
    const [sales, processing] = await Promise.all([
      this.salesRepo.find({
        where: { buyerCustomerId: customer.id },
        order: { saleDate: 'DESC' },
        take: 20,
      }),
      this.jobsRepo.find({
        where: { customerId: customer.id },
        order: { processedAt: 'DESC' },
        take: 20,
      }),
    ]);
    // Müşteriye yalnız aşamanın adı gider (iç not ve geçmiş yok).
    const stages: { id: string; name: string }[] = await this.salesRepo.manager.query(
      `SELECT id, name FROM job_stages WHERE shop_id = $1 AND deleted_at IS NULL`,
      [customer.shopId],
    );
    const stageName = new Map(stages.map((s) => [s.id, s.name]));
    return {
      sales: sales.map((s) => ({
        id: s.id,
        date: s.saleDate,
        total: s.inTotal ? null : Number(s.saleTotal),
        currency: s.currency,
      })),
      processing: processing.map((j) => ({
        id: j.id,
        date: j.processedAt,
        item: j.plate?.name ?? j.title ?? null,
        total: j.inTotal ? null : Number(j.totalCost),
        currency: j.currency,
        status: j.status,
        stage: j.stageId ? (stageName.get(j.stageId) ?? null) : null,
      })),
    };
  }

  // ── Prova onayı ve müşteriye açılmış iş dosyaları ──────────────────

  private async scope(token: string): Promise<CustomerScope> {
    const c = await this.resolve(token);
    return { kind: 'portal', customerId: c.id, shopId: c.shopId, name: (c.companyName || c.name).slice(0, 160) };
  }

  async proofs(token: string) {
    return this.field.listProofs(await this.scope(token));
  }

  async proofFile(token: string, id: string) {
    return this.field.proofFile(await this.scope(token), id);
  }

  async respondProof(token: string, id: string, decision: ProofDecision, note: string | undefined, ip: string | null) {
    return this.field.respond(await this.scope(token), id, decision, note, ip);
  }

  async files(token: string) {
    return this.field.listFiles(await this.scope(token));
  }

  async file(token: string, id: string) {
    return this.field.file(await this.scope(token), id);
  }

  /**
   * Jetonun müşterisini bulur ve isteği o müşterinin dükkânına bağlar: portal
   * oturumsuzdur, dükkânı jeton belirler. (Jetonlar tüm dükkânlarda
   * tekildir; arama bu yüzden dükkân süzgecisiz yapılır.)
   */
  private async resolve(token: string): Promise<Customer> {
    const customer = await ShopContext.unscoped(() =>
      this.customersService.findByPortalToken(token),
    );
    if (!customer) {
      throw new NotFoundException('Geçersiz veya iptal edilmiş portal bağlantısı.');
    }
    // Kapatılmış, silinmiş, askıya alınmış ya da onay bekleyen işletmenin portalı açılmaz (bağlantı aynı yanıtı verir).
    const shop: { ok: boolean }[] = await this.salesRepo.manager.query(
      `SELECT (is_active AND status = 'active' AND deleted_at IS NULL) AS ok FROM shops WHERE id = $1`,
      [customer.shopId],
    );
    if (!shop[0]?.ok) {
      throw new NotFoundException('Geçersiz veya iptal edilmiş portal bağlantısı.');
    }
    ShopContext.enter(customer.shopId);
    return customer;
  }
}
