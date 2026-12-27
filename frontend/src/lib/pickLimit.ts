/**
 * Malzeme seçicileri sunucudan en çok 100 kalem ister. Süzgece daha çok kalem uyuyorsa listenin kısaltıldığını
 * söyleyen not; uymuyorsa undefined.
 */
export function pickLimitNote(shown: number, total: number | undefined): string | undefined {
  if (!total || total <= shown) return undefined;
  return `Uyan ${total} kalemden ilk ${shown} tanesi listeleniyor (A→Z). Aradığınız yoksa yazarak arayın.`;
}
