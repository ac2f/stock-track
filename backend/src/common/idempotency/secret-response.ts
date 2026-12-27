/** Tek kez gösterilen gizli yanıt alanları: oturum belgeleri, iki adımlı doğrulama anahtarı ve kurtarma kodları. */
const SECRET_FIELDS = ['accessToken', 'refreshToken', 'twoFactorToken', 'recoveryCodes', 'otpauthUri'] as const;

/** Yerel sunucu anahtarı (`str_…`): veritabanında yalnız özeti durur. */
const isReplicaToken = (v: unknown) => typeof v === 'string' && v.startsWith('str_');

/**
 * Yanıt tekrar koruması tablosuna yazılmamalı mı? Tablo (ve yedekleri) düz metindir; giriş yanıtı saklanınca
 * tabloyu okuyan herkes o oturumu açabilirdi. Gizli alan yanıtın kökünde, `data` ya da `data.auth` içindedir.
 */
export function hasSecret(body: unknown): boolean {
  const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null);
  const root = obj(body);
  const data = obj(root?.data);
  return [root, data, obj(root?.auth), obj(data?.auth)].some(
    (o) => !!o && (SECRET_FIELDS.some((f) => o[f] != null) || isReplicaToken(o.token)),
  );
}

/** Aynı kuralın veritabanındaki karşılığı: eskiden saklanmış gizli yanıtları bulur. */
export const SECRET_BODY_SQL = `"body"::text ~ '"(${SECRET_FIELDS.join('|')})": *["\\[]|"token": *"str_'`;
