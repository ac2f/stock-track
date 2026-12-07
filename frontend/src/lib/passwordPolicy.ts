/**
 * Parola kuralının arayüz tarafı (sunucudaki `password-policy.ts` ile aynı ilkeler): kullanıcı yazarken anında
 * görür. "Çok yaygın parola" denetimi yalnız sunucudadır (liste istemciye taşınmaz); ret iletisi forma yansır.
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_RULE_TEXT = 'En az 10 karakter; harf ve rakam içermeli. Çok yaygın parolalar kabul edilmez.';

export interface PasswordChecks {
  length: boolean;
  letter: boolean;
  digit: boolean;
}

export function passwordChecks(pw: string): PasswordChecks {
  return {
    length: [...pw].length >= PASSWORD_MIN_LENGTH,
    letter: /\p{L}/u.test(pw),
    digit: /\d/.test(pw),
  };
}

/** Kural ihlali varsa kısa Türkçe ileti, yoksa null. */
export function passwordProblem(pw: string): string | null {
  const c = passwordChecks(pw);
  if (!c.length) return `Parola en az ${PASSWORD_MIN_LENGTH} karakter olmalı.`;
  if (!c.letter || !c.digit) return 'Parola en az bir harf ve bir rakam içermeli.';
  return null;
}

/** Gizli anahtarı okunur gruplara böler ("ABCD EFGH ..."): elle girerken kolaylık. */
export function groupSecret(secret: string): string {
  return secret.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
}

/** Kurtarma kodu mu (xxxxx-xxxxx) yoksa 6 haneli uygulama kodu mu? Alanın tipi/uzunluğu buna göre ayarlanır. */
export function looksLikeRecoveryCode(input: string): boolean {
  return /^[a-z2-9]{5}-?[a-z2-9]{5}$/i.test(input.trim());
}
