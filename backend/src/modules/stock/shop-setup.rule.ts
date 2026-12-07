/** Sihirbaz otomatik açılışı için işletme hesabının azami yaşı (gün). 14 gün ve üstü: hiç açılmaz. */
export const SETUP_AUTO_OPEN_DAYS = 14;

export interface SetupAutoOpenInput {
  /** Kullanıcı işletme yöneticisi mi (çalışana hiç açılmaz). */
  isAdmin: boolean;
  /** İşletme hesabının açılış zamanı (shops.created_at). */
  shopCreatedAt: Date | string | null | undefined;
  status: 'pending' | 'completed' | 'dismissed';
  /** "Bir daha gösterme" seçildi mi (sunucuda; cihazdan bağımsız). */
  neverShow: boolean;
  now?: Date;
}

/** İşletme hesabının yaşı (gün, ondalıklı); bilinmiyorsa sonsuz (otomatik açılmaz). */
export function shopAgeDays(createdAt: Date | string | null | undefined, now: Date = new Date()): number {
  if (!createdAt) return Infinity;
  const t = new Date(createdAt).getTime();
  return Number.isFinite(t) ? (now.getTime() - t) / 86_400_000 : Infinity;
}

/**
 * Kurulum sihirbazı girişten sonra KENDİLİĞİNDEN açılsın mı? Yalnız: işletme yöneticisi, hesap 14 günden yeni, kurulum
 * tamamlanmamış/ertelenmemiş ve "bir daha gösterme" seçilmemişse. Eski hesaplarda hiç açılmaz; yalnız kullanıcı tıklarsa
 * (Ayarlar / Yardım / SetupReopenCard). Sunucu ve arayüz AYNI kuralı kullanır (arayüzde frontend/src/features/setup/setup-rule.ts).
 */
export function shouldAutoOpenSetup(i: SetupAutoOpenInput): boolean {
  if (!i.isAdmin) return false;
  if (i.neverShow) return false;
  if (i.status !== 'pending') return false;
  return shopAgeDays(i.shopCreatedAt, i.now) < SETUP_AUTO_OPEN_DAYS;
}
