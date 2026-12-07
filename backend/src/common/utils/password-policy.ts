import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * Parola kuralı (TEK yer): kayıt, sıfırlama, değiştirme, müşteri hesabı ve ekip üyesi oluşturma aynı
 * yardımcıyı kullanır. Kural yalnız YENİ parolalara uygulanır; var olan parolalar geçerli kalır
 * (giriş ekranı parolayı bu kurala sokmaz).
 */
export const PASSWORD_MIN_LENGTH = 10;
/** bcrypt ilk 72 baytı kullanır; fazlası sessizce kesilmesin diye reddedilir. */
export const PASSWORD_MAX_BYTES = 72;

/** Çok yaygın parolalar (küçük harfe indirgenmiş; sonuna eklenen rakam/işaretler ayrıca soyulur). */
const COMMON = new Set([
  'password', 'parola', 'sifre', 'sifreniz', 'qwerty', 'qwertyuiop', 'qwertyuiopasdfghjkl', 'asdfghjkl', 'zxcvbnm',
  'azerty', 'abc', 'abcdef', 'abcdefgh', 'abcdefghij', 'iloveyou', 'sevgilim', 'canim', 'turkiye', 'istanbul',
  'ankara', 'izmir', 'galatasaray', 'fenerbahce', 'besiktas', 'trabzonspor', 'admin', 'administrator', 'root',
  'letmein', 'welcome', 'monkey', 'dragon', 'master', 'login', 'princess', 'football', 'baseball', 'sunshine',
  'superman', 'batman', 'trustno', 'stocktrack', 'stoktakip', 'stok', 'tabela', 'reklam', 'owner', 'calisan',
  'kullanici', 'user', 'test', 'deneme', 'merhaba', 'selam', 'passw0rd', 'p4ssword', 'pass', 'secret', 'changeme',
  'default', 'guest', 'internet', 'computer', 'bilgisayar', 'ataturk', 'mustafa', 'ahmet', 'mehmet', 'ali',
  '1q2w3e4r', '1qaz2wsx', '1qazxsw2', 'q1w2e3r4', 'qazwsx', 'zaq12wsx', 'asdasd', 'asdfgh', 'qweasd', 'qweasdzxc',
  'aaaaaa', 'abc123', 'a1b2c3', 'iloveyou1',
]);

/** Parola yalnız bu karakter katarından oluşuyorsa (ör. 1234567890a) yaygın sayılır. */
const SEQUENCES = ['0123456789', '9876543210', 'abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcba', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

function isCommon(password: string): boolean {
  const lower = fold(password);
  if (COMMON.has(lower)) return true;
  // Yaygın sözcük + rakam/işaret kuyruğu ("Password1234!", "sifre123456")
  const stripped = lower.replace(/[\d\W_]+$/u, '');
  if (stripped && COMMON.has(stripped)) return true;
  const leetless = stripped.replace(/0/g, 'o').replace(/@/g, 'a').replace(/\$/g, 's');
  if (leetless && COMMON.has(leetless)) return true;
  // Tek karakterin tekrarı ya da klavye/rakam dizisinin parçası
  if (/^(.)\1+$/u.test(lower)) return true;
  const alnum = lower.replace(/[^a-z0-9]/g, '');
  // Dizinin kendisi ya da başına/sonuna 1-2 karakter eklenmişi ("1234567890a")
  const variants = [alnum, alnum.slice(0, -1), alnum.slice(0, -2), alnum.slice(1), alnum.slice(2)];
  if (variants.some((v) => v.length >= 8 && SEQUENCES.some((s) => s.includes(v)))) return true;
  return false;
}

export interface PasswordContext {
  email?: string;
  fullName?: string;
}

/** Kural ihlali varsa Türkçe iletiyi, parola uygunsa null döner. */
export function passwordProblem(password: unknown, ctx: PasswordContext = {}): string | null {
  if (typeof password !== 'string') return 'Parola metin olmalı.';
  if ([...password].length < PASSWORD_MIN_LENGTH) return `Parola en az ${PASSWORD_MIN_LENGTH} karakter olmalı.`;
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) return `Parola en çok ${PASSWORD_MAX_BYTES} bayt (yaklaşık ${PASSWORD_MAX_BYTES} karakter) olabilir.`;
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'Parola en az bir harf ve bir rakam içermeli.';
  if (isCommon(password)) return 'Bu parola çok yaygın; tahmin edilmesi kolay. Başka bir parola seçin.';
  const local = ctx.email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && fold(password).includes(fold(local))) return 'Parola e-posta adresinizi içermemeli.';
  return null;
}

/** class-validator: DTO alanına parola kuralını uygular. */
export function IsAppPassword(options?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isAppPassword',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) => passwordProblem(value) === null,
        defaultMessage: (args) => passwordProblem(args?.value) ?? 'Parola geçersiz.',
      },
    });
  };
}
