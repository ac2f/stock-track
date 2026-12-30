/** Ne kadar önce: "az önce", "12 dk önce", "3 saat önce", "dün", "5 gün önce", daha eskiyse tarih. */
export function agoFrom(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'hiç';
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 120) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86_400) return `${Math.floor(s / 3600)} saat önce`;
  const days = Math.floor(s / 86_400);
  if (days === 1) return 'dün';
  if (days <= 30) return `${days} gün önce`;
  return new Date(iso).toLocaleDateString('tr-TR');
}

/** Kiralama süresi: "süresiz", "12 gün kaldı", "bugün bitiyor", "3 gün önce bitti". */
export function daysLeftText(days: number | null): string {
  if (days === null) return 'süresiz';
  if (days < 0) return `${-days} gün önce bitti`;
  return days === 0 ? 'bugün bitiyor' : `${days} gün kaldı`;
}
