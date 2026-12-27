/**
 * Sürüklenen işlerin yeni sırasını bütün kuyruğa yerleştirir: `moved` yalnız kendi eski yerleri arasında
 * yer değiştirir, ekranda görünmeyen (süzülmüş ya da başka gruptaki) işler yerinde kalır.
 * Kuyrukta olmayan kimlikler yok sayılır.
 */
export function placeInSlots(queue: string[], moved: string[]): string[] {
  const known = new Set(queue);
  const next = [...new Set(moved)].filter((id) => known.has(id));
  const slots = new Set(next);
  let k = 0;
  return queue.map((id) => (slots.has(id) ? next[k++] : id));
}
