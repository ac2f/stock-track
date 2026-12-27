/** Vitrinden gelen, henüz açılmamış istekler (menü rozetiyle aynı yanıttan). */
export interface ShowcaseSummary {
  count: number;
  latest: { id: string; title: string; at: string } | null;
}

/** Gösterilecek bildirim; en yeni istek bu tarayıcıda daha önce söylendiyse (`saidAt`) yok. */
export function showcaseNotice(s: ShowcaseSummary | undefined, saidAt: string | null): string | null {
  if (!s?.latest || (saidAt && Date.parse(s.latest.at) <= Date.parse(saidAt))) return null;
  return s.count > 1 ? `Vitrinden ${s.count} yeni teklif isteği bekliyor` : `Vitrinden teklif isteği: ${s.latest.title}`;
}

const key = (shopId: string) => `st.showcaseNotice.${shopId}`;

export function readSaidAt(shopId: string): string | null {
  try {
    return localStorage.getItem(key(shopId));
  } catch {
    return null;
  }
}

export function writeSaidAt(shopId: string, at: string): void {
  try {
    localStorage.setItem(key(shopId), at);
  } catch {
    /* depolama kapalı */
  }
}
