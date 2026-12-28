/** Ekran kilidinin süre hesabı (saatle; sayaç uyuyan bilgisayarda durur). */
export function idleLimitMs(minutes: number): number {
  return (Number.isFinite(minutes) ? Math.max(1, minutes) : 5) * 60_000;
}

/** Kilitlenmeye kalan süre; 0 = süre doldu. `last`: son işlemin zamanı, bilinmiyorsa null. */
export function idleLeftMs(last: number | null, now: number, minutes: number): number {
  const limit = idleLimitMs(minutes);
  if (last === null || !Number.isFinite(last) || last > now) return limit;
  return Math.max(0, limit - (now - last));
}
