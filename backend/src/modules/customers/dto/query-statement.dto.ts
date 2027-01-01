import { BalanceTotal, Balances } from '../../../common/money/currency';
import { IsDateString, IsIn, IsOptional } from 'class-validator';
import { CustomerLedgerEntry } from '../entities/customer-ledger-entry.entity';
import { DOC_DETAILS, DocDetail } from '../../../common/utils/doc-detail';
import type { PendingJobs } from '../services/pending-jobs';
import type { StatementDailyRow, StatementDay, StatementEntryDetail } from '../services/statement-view';

/** Ekstrenin hangi dönemi kapsadığı. */
export type StatementScope = 'since-settlement' | 'all' | 'custom';

/**
 * Cari ekstre dönemi.
 *  - varsayılan → borcun en son kapandığı andan bugüne,
 *  - scope=all  → tüm geçmiş,
 *  - from/to    → serbest aralık (borç kapanmadan öncesi de görülebilir).
 */
export class QueryStatementDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsIn(['since-settlement', 'all'])
  scope?: 'since-settlement' | 'all';

  /** Ayrıntı düzeyi; verilmezse uç noktalar işletme ayarını kullanır. */
  @IsOptional()
  @IsIn(DOC_DETAILS)
  detail?: DocDetail;

  /** Belgenin biçimi: 'daily' → gün başına bir satır (basit görünüm). */
  @IsOptional()
  @IsIn(['lines', 'daily'])
  view?: 'lines' | 'daily';

  /** Bekleyen işler bölümü belgede çıksın mı? (varsayılan evet) */
  @IsOptional()
  @IsIn(['show', 'hide'])
  pending?: 'show' | 'hide';
}

/** Dönemlenmiş cari ekstre. */
export interface CustomerStatement {
  /** Dönemdeki hareketler (eskiden yeniye). */
  entries: CustomerLedgerEntry[];
  /** Dönem başındaki bakiye (devir), birim birim. */
  opening: Balances;
  /** Dönem sonundaki bakiye, birim birim. */
  closing: Balances;
  /** Kapanışın tek birimdeki karşılığı (güncel kur); gerekmiyorsa null. */
  total: BalanceTotal | null;
  /** Hesap birimi dışında hareket ya da bakiye var: tutarlar sembolleriyle yazılır. */
  foreign: boolean;
  /** `opening` / `closing` içindeki hesap birimi (TRY) payı. */
  openingBalance: number;
  closingBalance: number;
  /** Borcun en son kapandığı (bakiyenin sıfırlandığı) an; yoksa null. */
  lastSettledAt: string | null;
  /** Dönemin fiilen başladığı ilk hareket tarihi. */
  from: string | null;
  to: string | null;
  scope: StatementScope;
  /** Dönemden önce hareket var mı (devir satırı gösterilmeli mi). */
  hasEarlier: boolean;
  /** Caride toplam hareket sayısı ("tümünü göster" için ipucu). */
  totalCount: number;
  /** Hareket kimliği → kaynağından çözülen kalem ayrıntısı (teklif, kalemler). */
  details: Record<string, StatementEntryDetail>;
  /** Gün → teklif/satış grubu → malzeme türü görünümü (ekran, PDF ve CSV aynı). */
  days: StatementDay[];
  /** Basit görünüm: gün başına yapılan iş, tahsilat ve bakiye. */
  daily: StatementDailyRow[];
  detail: DocDetail;
  /** Borcu henüz yazılmamış açık işler: bakiyeye girmez, dönemden bağımsızdır. */
  pending: PendingJobs;
}
