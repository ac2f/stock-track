import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { resolveDocumentVat, VatConfig } from '../../common/money/vat-doc';
import { VatDocResult, VatLineInput } from '../../common/money/vat-calc';
import { ShopContext } from '../../common/shop/shop-context';
import { FinanceSettings, SettingsService } from '../settings/settings.service';
import { ShopAccessService } from '../shops/shop-access.service';
import { allocateDocNo, DocNoKind } from './doc-number';

/** Vade tarihi = belge günü + ödeme koşulu (gün); YYYY-AA-GG. Koşul yoksa/0 ise vadesiz (null). */
export function dueDateOf(docDate: Date, termDays: number | null | undefined): string | null {
  if (!termDays || termDays <= 0) return null;
  const d = new Date(docDate.getTime());
  d.setDate(d.getDate() + termDays);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Mali belgelerin ortak hizmetleri: KDV ayarı + hesap, belge numarası, vade.
 * (docs/MALI.md) Satış, teklif ve satın alma aynı kapıdan geçer; yuvarlama kuralı vat-calc.ts'dedir.
 */
@Injectable()
export class FiscalService {
  constructor(
    private readonly settings: SettingsService,
    private readonly access: ShopAccessService,
  ) {}

  /**
   * Gelişmiş mali özellikler bu işletmede açık mı (platform ayarı + işletme özelliği)? Kapalıyken KDV,
   * kredi limiti ve belge numarası gösterimi devre dışıdır; mevcut eski davranış birebir sürer.
   */
  advancedFinance(manager?: EntityManager): Promise<boolean> {
    return this.access.advancedFinanceOf(ShopContext.requireShopId(), manager);
  }

  /**
   * Mali ayarlar. Çağıran bir transaction içindeyse `manager` verilmelidir: ayar AYNI bağlantıdan okunur
   * (transaction açıkken havuzdan ikinci bağlantı beklemek, yoğun anda havuzu kilitleyip istekleri zaman
   * aşımına düşürür). Ayar satırı hiç yazılmamışsa varsayılanlar (KDV kapalı) döner.
   */
  async finance(manager?: EntityManager): Promise<FinanceSettings> {
    const stored = await this.storedFinance(manager);
    // Gelişmiş mali özellikler kapalıysa KDV de kapalıdır (işletme ayarındaki değer saklanır, geri açılabilir).
    if (stored.vatEnabled && !(await this.advancedFinance(manager))) return { ...stored, vatEnabled: false };
    return stored;
  }

  private async storedFinance(manager?: EntityManager): Promise<FinanceSettings> {
    if (!manager) return this.settings.getFinance();
    const rows: {
      vat_enabled: boolean;
      vat_default_rate: string;
      vat_price_mode: string;
      default_payment_term_days: number;
    }[] = await manager.query(
      `SELECT vat_enabled, vat_default_rate, vat_price_mode, default_payment_term_days
         FROM app_settings WHERE shop_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`,
      [ShopContext.requireShopId()],
    );
    const r = rows[0];
    if (!r) return { vatEnabled: false, vatDefaultRate: 20, vatPriceMode: 'excluded', defaultPaymentTermDays: 0 };
    return {
      vatEnabled: !!r.vat_enabled,
      vatDefaultRate: Number(r.vat_default_rate ?? 20),
      vatPriceMode: r.vat_price_mode === 'included' ? 'included' : 'excluded',
      defaultPaymentTermDays: Number(r.default_payment_term_days ?? 0),
    };
  }

  async vatConfig(manager?: EntityManager): Promise<VatConfig> {
    const f = await this.finance(manager);
    return { enabled: f.vatEnabled, defaultRate: f.vatDefaultRate, priceMode: f.vatPriceMode };
  }

  /** KDV kapalıysa null (çağıran eski hesabını kullanır). Geçersiz oran/tevkifat → 400. */
  async computeVat(
    requestedMode: string | null | undefined,
    lines: VatLineInput[],
    discount = 0,
    manager?: EntityManager,
  ): Promise<VatDocResult | null> {
    const cfg = await this.vatConfig(manager);
    try {
      return resolveDocumentVat(cfg, requestedMode, lines, discount);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }

  nextDocNo(manager: EntityManager, kind: DocNoKind, at?: Date): Promise<string> {
    return allocateDocNo(manager, kind, at);
  }

  /** Belge için etkin ödeme koşulu: belgede verilen → müşteri varsayılanı → işletme varsayılanı. */
  async resolveTermDays(
    requested: number | null | undefined,
    customerDefault?: number | null,
    manager?: EntityManager,
  ): Promise<number> {
    if (requested != null) return requested;
    if (customerDefault != null) return customerDefault;
    return (await this.finance(manager)).defaultPaymentTermDays;
  }
}
