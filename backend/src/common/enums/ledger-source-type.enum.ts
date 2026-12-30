/** Bir cari hareketinin kaynağı (hangi olaydan doğdu). */
export enum LedgerSourceType {
  OPENING = 'opening', // Açılış bakiyesi
  PROCESSING = 'processing', // İşleme/üretim faturalandı (DEBIT)
  SALE = 'sale', // Satış: alıcı borçlanır (DEBIT) / sahip alacaklanır (CREDIT)
  QUOTE = 'quote', // Toplam fiyatlı teklif: bütün işleri bitince tek borç (DEBIT)
  PAYMENT = 'payment', // Ödeme/tahsilat
  DISCOUNT = 'discount', // İndirim / borç yuvarlama (CREDIT) — ekstrede ayrı görünür
  MANUAL_ADJUSTMENT = 'manual_adjustment', // Manuel düzeltme
}
