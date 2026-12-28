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

const slots = new Map<string, { busy: number; waiting: (() => void)[] }>();

/** Aynı anahtarla en çok `max` iş birlikte yürür (bu süreç içinde); fazlası sırasını bekler. */
export async function atMost<T>(key: string, max: number, fn: () => Promise<T>): Promise<T> {
  let s = slots.get(key);
  if (!s) slots.set(key, (s = { busy: 0, waiting: [] }));
  // Yer, bekleyene bırakan tarafından devredilir (araya yeni gelen giremez).
  if (s.busy >= max) await new Promise<void>((go) => s.waiting.push(go));
  else s.busy++;
  try {
    return await fn();
  } finally {
    const next = s.waiting.shift();
    if (next) next();
    else if (--s.busy === 0) slots.delete(key);
  }
}
