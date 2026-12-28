import { atMost, inOrder } from './in-order';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('sıraya alma', () => {
  const measure = async (run: (fn: () => Promise<void>, i: number) => Promise<unknown>) => {
    let now = 0;
    let peak = 0;
    let done = 0;
    await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) =>
        run(async () => {
          peak = Math.max(peak, ++now);
          await wait(2);
          now--;
          done++;
          if (i % 3 === 0) throw new Error('boom');
        }, i),
      ),
    );
    return { peak, done };
  };

  it('aynı anahtarın işleri tek tek yürür, hata sırayı bozmaz', async () => {
    expect(await measure((fn) => inOrder('a', fn))).toEqual({ peak: 1, done: 12 });
  });

  it('en çok istenen sayıda iş birlikte yürür, hepsi biter', async () => {
    expect(await measure((fn) => atMost('b', 3, fn))).toEqual({ peak: 3, done: 12 });
  });

  it('başka anahtar beklemez', async () => {
    expect((await measure((fn, i) => atMost(`c${i}`, 1, fn))).peak).toBe(12);
  });
});
