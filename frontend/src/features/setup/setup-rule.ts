/**
 * Kurulum sihirbazının girişten sonra KENDİLİĞİNDEN açılma kuralı (saf işlev; sunucudaki shop-setup.rule.ts ile aynı).
 * Yalnız: işletme yöneticisi, işletme hesabı 14 günden yeni, kurulum bekliyor (tamamlanmamış/ertelenmemiş) ve
 * "bir daha gösterme" seçilmemiş (hem sunucuda hem bu cihazda). 14 günden eski hesapta hiç açılmaz; yalnız kullanıcı
 * tıklarsa (Ayarlar › Kurulum sihirbazı, yardım ya da SetupReopenCard).
 */
export const SETUP_AUTO_OPEN_DAYS = 14;

export interface SetupAutoOpenInput {
  isShopAdmin: boolean;
  /** İşletme hesabının açılış zamanı (shop.createdAt). */
  shopCreatedAt: string | Date | null | undefined;
  status: 'pending' | 'completed' | 'dismissed';
  /** Sunucudaki "bir daha gösterme" bayrağı (shop_setups.never_show). */
  neverShowServer: boolean;
  /** Bu cihazdaki bayrak (localStorage; kullanıcı + işletme başına). */
  neverShowLocal: boolean;
  now?: Date;
}

export function shopAgeDays(createdAt: string | Date | null | undefined, now: Date = new Date()): number {
  if (!createdAt) return Infinity;
  const t = new Date(createdAt).getTime();
  return Number.isFinite(t) ? (now.getTime() - t) / 86_400_000 : Infinity;
}

export function shouldAutoOpenSetup(i: SetupAutoOpenInput): boolean {
  if (!i.isShopAdmin) return false;
  if (i.neverShowServer || i.neverShowLocal) return false;
  if (i.status !== 'pending') return false;
  return shopAgeDays(i.shopCreatedAt, i.now) < SETUP_AUTO_OPEN_DAYS;
}

/** localStorage anahtarı: kullanıcı + işletme başına (aynı tarayıcıda başka hesap etkilenmesin). */
export function setupNeverKey(userId: string, shopId: string): string {
  return `st_setup_never:${userId}:${shopId}`;
}

export function readSetupNever(userId: string | undefined, shopId: string | undefined): boolean {
  if (!userId || !shopId) return false;
  try {
    return localStorage.getItem(setupNeverKey(userId, shopId)) === '1';
  } catch {
    return false;
  }
}

export function writeSetupNever(userId: string | undefined, shopId: string | undefined): void {
  if (!userId || !shopId) return;
  try {
    localStorage.setItem(setupNeverKey(userId, shopId), '1');
  } catch {
    // Depolama kapalıysa sunucudaki bayrak yeter.
  }
}
