/*
 * KDV / tevkifat / iskonto hesap çekirdeği — TEK YUVARLAMA KURALI BURADADIR.
 *
 * Bu dosya ön yüzde frontend/src/lib/vatCalc.ts olarak BİREBİR aynıdır (bir test
 * iki dosyanın içeriğini karşılaştırır). Değiştirirken ikisini birlikte değiştirin;
 * ortak örnekler shared/fiscal/vat-cases.json'dadır.
 *
 * Yuvarlama kuralı (docs/MALI.md § Yuvarlama):
 *  - Bütün hesap TAM SAYI KURUŞ ile yapılır; kayan nokta yalnız girişte (kuruşa çevirme) ve çıkışta görülür.
 *  - Bir bölme sonucu kuruş altı kalırsa YARIM KURUŞ SIFIRDAN UZAĞA yuvarlanır (0,005 → 0,01).
 *  - KDV, tevkifat ve iskonto payı KALEM BAŞINA yuvarlanır; belge toplamları yuvarlanmış kalem değerlerinin
 *    TOPLAMIDIR (GİB e-Fatura uygulamasıyla aynı). Böylece "kalemlerin toplamı = belge toplamı" her zaman tutar.
 *  - KDV dahil fiyatta matrah = round(brüt / (1 + oran)), KDV = brüt − matrah (matrah + KDV = brüt, kuruşu kuruşuna).
 *
 * Hesap sırası (iskonto sırası):
 *  1) kalem tutarı (miktar × birim fiyat; girildiği biçimde: KDV dahil ya da hariç),
 *  2) belge iskontosu kalemlere tutarlarıyla orantılı paylaştırılır (son kalem kalanı alır) ve kalemden düşülür,
 *  3) matrah ve KDV (oran kalemindir),
 *  4) tevkifat = KDV × n/10 (kalem başına),
 *  5) genel toplam = matrah + KDV; ödenecek = genel toplam − tevkifat.
 */

/** Belgenin fiyat biçimi. `none`: KDV bilgisi yok (eski kayıt / KDV kapalı işletme). */
export type VatMode = 'none' | 'excluded' | 'included';

export const VAT_MODES: readonly VatMode[] = ['none', 'excluded', 'included'];

/** Türkiye'de yürürlükteki genel KDV oranları (işletme kendi oranlarını ekleyebilir). */
export const STANDARD_VAT_RATES: readonly number[] = [0, 1, 10, 20];

/** KDV tevkifatı oranları (pay; payda 10): 2/10 … 10/10. 0 = tevkifat yok. */
export const WITHHOLDING_TENTHS: readonly number[] = [0, 2, 3, 4, 5, 7, 9, 10];

export interface VatLineInput {
  /** Kalem tutarı (miktar × birim fiyat), belgenin fiyat biçiminde, 2 ondalık. */
  amount: number;
  /** KDV oranı (yüzde, ör. 20). `none` kipinde yok sayılır. */
  vatRate?: number | null;
  /** Tevkifat payı (n/10). Boş ya da 0 = yok. */
  withholdingTenths?: number | null;
  /** Belge iskontosundan pay alır mı (verilmezse evet). */
  discountable?: boolean;
}

export interface VatLineResult {
  /** Girilen kalem tutarı. */
  amount: number;
  /** Belge iskontosundan bu kaleme düşen pay. */
  discount: number;
  /** Matrah (KDV hariç, iskonto düşülmüş). */
  net: number;
  vatRate: number;
  vat: number;
  withholdingTenths: number;
  withholding: number;
  /** Matrah + KDV. */
  gross: number;
  /** Genel toplam − tevkifat. */
  payable: number;
}

export interface VatBreakdownRow {
  vatRate: number;
  net: number;
  vat: number;
  withholding: number;
}

export interface VatDocResult {
  mode: VatMode;
  lines: VatLineResult[];
  /** Kalem tutarlarının toplamı (girildiği biçimde). */
  subtotal: number;
  discount: number;
  netTotal: number;
  vatTotal: number;
  withholdingTotal: number;
  /** Matrah + KDV. */
  grandTotal: number;
  /** Müşteriden alınacak (cariye yazılan): genel toplam − tevkifat. */
  payableTotal: number;
  /** Oran başına KDV dökümü (artan oran sırasıyla). */
  breakdown: VatBreakdownRow[];
}

/** Tutarı kuruşa çevirir (2 ondalığa yuvarlanmış girdi için kesin; yarım kuruş sıfırdan uzağa). */
export function toKurus(amount: number): number {
  const n = Number(amount) || 0;
  const sign = n < 0 ? -1 : 1;
  // toFixed(6): 1.005*100 = 100.49999… gibi ikili gösterim hatalarını giderir.
  return sign * Math.round(Number((Math.abs(n) * 100).toFixed(6)));
}

export function fromKurus(kurus: number): number {
  return kurus / 100;
}

/** a × b / c, yarım birim sıfırdan uzağa yuvarlanarak (tam sayı; taşma olmasın diye BigInt). */
export function mulDivRound(a: number, b: number, c: number): number {
  if (c === 0) throw new Error('Sıfıra bölme');
  const num = BigInt(a) * BigInt(b);
  const den = BigInt(c);
  const neg = num < BigInt(0) !== den < BigInt(0);
  const an = num < BigInt(0) ? -num : num;
  const ad = den < BigInt(0) ? -den : den;
  const q = (an * BigInt(2) + ad) / (ad * BigInt(2));
  return Number(neg ? -q : q);
}

/** Tutarı kuruşa yuvarlar (tek kural: yarım kuruş sıfırdan uzağa). */
export function roundKurus(amount: number): number {
  return fromKurus(toKurus(amount));
}

/** Oranı baz puana çevirir (20 → 2000; 0,5 → 50). Oranlar en çok 2 ondalıktır. */
function rateBp(rate: number): number {
  return Math.round(Number((Number(rate) * 100).toFixed(6)));
}

/** Geçerli bir KDV oranı mı (0–100, en çok 2 ondalık)? */
export function isValidVatRate(rate: unknown): rate is number {
  return (
    typeof rate === 'number' &&
    Number.isFinite(rate) &&
    rate >= 0 &&
    rate <= 100 &&
    Math.abs(rate * 100 - Math.round(rate * 100)) < 1e-6
  );
}

export function isValidWithholding(tenths: unknown): tenths is number {
  return typeof tenths === 'number' && Number.isInteger(tenths) && tenths >= 0 && tenths <= 10;
}

/**
 * `total` kuruşu `weights` oranında paylaştırır: her pay round(total × w / Σw), son (ağırlığı olan)
 * kalem kalanı alır — teklif dönüşümündeki kombinasyon indirimi paylaştırmasıyla aynı yöntem.
 * Pay toplamı daima `total`'dır; ağırlıkların toplamı 0 ise hepsi 0.
 */
export function allocateKurus(total: number, weights: number[]): number[] {
  const out = weights.map(() => 0);
  const sum = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (!total || sum <= 0) return out;
  let lastIdx = -1;
  weights.forEach((w, i) => {
    if (w > 0) lastIdx = i;
  });
  let left = total;
  weights.forEach((w, i) => {
    if (w <= 0) return;
    const share = i === lastIdx ? left : mulDivRound(total, w, sum);
    out[i] = share;
    left -= share;
  });
  return out;
}

/** Tek kalemin matrah/KDV/tevkifatı (kuruş). `base`: iskonto düşülmüş tutar, fiyat biçiminde. */
function lineKurus(
  mode: VatMode,
  base: number,
  rate: number,
  tenths: number,
): { net: number; vat: number; withholding: number } {
  if (mode === 'none') return { net: base, vat: 0, withholding: 0 };
  const bp = rateBp(rate);
  let net: number;
  let vat: number;
  if (mode === 'included') {
    net = mulDivRound(base, 10000, 10000 + bp);
    vat = base - net;
  } else {
    net = base;
    vat = mulDivRound(net, bp, 10000);
  }
  const withholding = tenths > 0 ? mulDivRound(vat, tenths, 10) : 0;
  return { net, vat, withholding };
}

/**
 * Belgenin bütün KDV hesabı. `discount`: belge iskontosu (fiyat biçiminde, kalem tutarlarının
 * toplamını aşamaz). `none` kipinde KDV ve tevkifat sıfırdır; matrah = tutar − iskonto (eski davranış).
 */
export function computeVatDocument(
  mode: VatMode,
  lines: VatLineInput[],
  discount = 0,
): VatDocResult {
  const amounts = lines.map((l) => toKurus(l.amount));
  const weights = lines.map((l, i) => (l.discountable === false ? 0 : Math.max(0, amounts[i])));
  const maxDiscount = weights.reduce((s, w) => s + w, 0);
  const disc = Math.min(Math.max(0, toKurus(discount)), maxDiscount);
  const shares = allocateKurus(disc, weights);

  const results: VatLineResult[] = [];
  const byRate = new Map<number, { net: number; vat: number; withholding: number }>();
  let sub = 0;
  let net = 0;
  let vat = 0;
  let wh = 0;
  lines.forEach((l, i) => {
    const rate = mode === 'none' ? 0 : Number(l.vatRate ?? 0);
    if (mode !== 'none' && !isValidVatRate(rate)) {
      throw new Error(`Geçersiz KDV oranı: ${String(l.vatRate)}`);
    }
    const tenths = mode === 'none' ? 0 : Number(l.withholdingTenths ?? 0);
    if (!isValidWithholding(tenths)) {
      throw new Error(`Geçersiz tevkifat oranı: ${String(l.withholdingTenths)}`);
    }
    const base = amounts[i] - shares[i];
    const k = lineKurus(mode, base, rate, tenths);
    sub += amounts[i];
    net += k.net;
    vat += k.vat;
    wh += k.withholding;
    const row = byRate.get(rate) ?? { net: 0, vat: 0, withholding: 0 };
    row.net += k.net;
    row.vat += k.vat;
    row.withholding += k.withholding;
    byRate.set(rate, row);
    results.push({
      amount: fromKurus(amounts[i]),
      discount: fromKurus(shares[i]),
      net: fromKurus(k.net),
      vatRate: rate,
      vat: fromKurus(k.vat),
      withholdingTenths: tenths,
      withholding: fromKurus(k.withholding),
      gross: fromKurus(k.net + k.vat),
      payable: fromKurus(k.net + k.vat - k.withholding),
    });
  });

  return {
    mode,
    lines: results,
    subtotal: fromKurus(sub),
    discount: fromKurus(disc),
    netTotal: fromKurus(net),
    vatTotal: fromKurus(vat),
    withholdingTotal: fromKurus(wh),
    grandTotal: fromKurus(net + vat),
    payableTotal: fromKurus(net + vat - wh),
    breakdown: [...byRate.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([vatRate, r]) => ({
        vatRate,
        net: fromKurus(r.net),
        vat: fromKurus(r.vat),
        withholding: fromKurus(r.withholding),
      })),
  };
}

/** KDV hariç birim fiyatı KDV dahile çevirir (yalnız gösterim/öneri için; kuruşa yuvarlanır). */
export function priceWithVat(price: number, rate: number): number {
  return fromKurus(mulDivRound(toKurus(price), 10000 + rateBp(rate), 10000));
}

/** KDV dahil birim fiyatı KDV hariçe çevirir (yalnız gösterim/öneri için; kuruşa yuvarlanır). */
export function priceWithoutVat(price: number, rate: number): number {
  return fromKurus(mulDivRound(toKurus(price), 10000, 10000 + rateBp(rate)));
}

/** "2/10" gibi gösterim; 0 → "". */
export function withholdingLabel(tenths: number | null | undefined): string {
  return tenths ? `${tenths}/10` : '';
}
