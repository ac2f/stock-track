import { ResolvedBusiness } from '../../settings/settings.service';

/**
 * Yazdırılan/indirilen her bilgi belgesinin altbilgisi (ürün konumlandırması: stok takip aracı,
 * muhasebe/fatura değil). Teklifte ayrıca QUOTE_DISCLAIMER kullanılır.
 */
export const DOC_DISCLAIMER =
  'Bilgi amaçlı iç kayıttır; VUK kapsamında fatura veya fatura yerine geçen belge değildir, mali değeri yoktur.';
export const QUOTE_DISCLAIMER =
  'Bu bir fiyat teklifidir; fatura veya mali belge değildir. Teklif, düzenleyen işletme ile alıcısı arasındadır.';

/** Belgenin tarafı (müşteri, cari…): ilk satır ad, kalanı ayrıntı. */
export interface Party {
  label: string;
  lines: string[];
}

/** Tek tablo: başlıklar, satırlar ve altında toplam satırları. */
export interface Section {
  /** Bölüm başlığı (opsiyonel). */
  title?: string;
  headers: string[];
  /** Sütun hizaları; verilmezse ilk sütun sola, kalanlar sağa yaslanır. */
  aligns?: ('left' | 'right')[];
  rows: (string | number)[][];
  /** Tablo altı toplam satırları (etiket → değer). Sonuncusu vurgulanır. */
  foot?: [string, string][];
  /** Son sütun (ör. bakiye) kalın yazılsın. */
  emphasizeLast?: boolean;
  /**
   * Satır başına görünüm (rows ile aynı sırada): gün başlığı, grup başlığı,
   * malzeme türü, girintili kalem… Verilmezse düz (zebra) tablo.
   */
  rowStyles?: (RowStyle | undefined)[];
  /** Satırın ilk hücresinden önce ayrı, renkli yazılan etiket (ekstre: Malzeme / İşleme). */
  rowTags?: (string | undefined)[];
}

/** Gruplu tablolarda satır görünümü (ekstre). */
export type RowStyle = 'opening' | 'day' | 'block' | 'group' | 'line' | 'sub' | 'entry';

/**
 * Bir belgenin yapısı. HTML (`DocumentHtmlService`) ve PDF
 * (`DocumentPdfService`) aynı modelden üretilir; böylece ekranda görülen ile
 * yazdırılan/indirilen aynı içeriktir.
 */
export interface DocModel {
  /** `logoPng`: onaylı işletme logosu (512×512 PNG); varsa başlıkta gösterilir. */
  business: ResolvedBusiness & { logoPng?: Buffer | null };
  docTitle: string;
  pageTitle: string;
  meta: [string, string][];
  parties: Party[];
  sections: Section[];
  note?: string | null;
}
