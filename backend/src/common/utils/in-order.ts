const tails = new Map<string, Promise<unknown>>();

/**
 * Aynı anahtarla verilen işler sırayla yürür (bu süreç içinde); başka anahtarlar beklemez. "Var mı diye bak, yoksa aç"
 * adımı üst üste binerse ikinci istek ya reddediliyor ya da aynı kaydın kopyasını açıyordu.
 */
export async function inOrder<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const before = tails.get(key) ?? Promise.resolve();
  const run = before.then(fn, fn);
  const tail = run.catch(() => undefined);
  tails.set(key, tail);
  try {
    return await run;
  } finally {
    if (tails.get(key) === tail) tails.delete(key);
  }
}
