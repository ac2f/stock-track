/**
 * Lisans doğrulama AÇIK anahtar(lar)ı (Ed25519, PEM). Lisans veren `node scripts/license.mjs keygen`
 * ile anahtar çifti üretir ve açık anahtarı buraya yazar (özel anahtar repoya GİRMEZ).
 *
 * Boşken lisans yalnız LICENSE_PUBLIC_KEY ortam değişkenindeki anahtarla doğrulanır. Üretimde (NODE_ENV=production)
 * burada bir anahtar varsa ortam değişkeni YOK SAYILIR: kurulumu yöneten biri kendi anahtarını tanımlayıp kendi
 * lisansını üretemesin.
 */
export const EMBEDDED_LICENSE_PUBLIC_KEYS: readonly string[] = [];
