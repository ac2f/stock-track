import { cleanDefinition, compileStrategy, runStrategy, StrategyDefinition, StrategyOutcome, SystemValues } from './strategy-definition';

const def = (steps: [string, string][], extra: Partial<StrategyDefinition> = {}): StrategyDefinition => ({
  days: 90, constants: [], inputs: [], steps: steps.map(([name, formula]) => ({ name, formula })), ...extra,
});
const compiled = (d: StrategyDefinition) => {
  const r = compileStrategy(d);
  if (!r.ok) throw new Error(JSON.stringify(r.problems));
  return r.compiled;
};
const run = (d: StrategyDefinition, sys: SystemValues = {}, values: Record<string, unknown> = {}): StrategyOutcome => runStrategy(compiled(d), sys, values);
const calc = (formula: string, sys: SystemValues = {}, extra: Partial<StrategyDefinition> = {}): number => {
  const r = run(def([['Fiyat', formula]], extra), sys);
  if (!r.ok) throw new Error(r.message);
  return r.steps[0].value;
};
const problem = (formula: string, extra: Partial<StrategyDefinition> = {}): string => {
  const r = compileStrategy(def([['Fiyat', formula]], extra));
  return r.ok ? '' : r.problems.map((p) => p.message).join(' | ');
};

/** İstekteki sınama stratejisi (hazır strateji olarak eklenmez). */
const SAMPLE = def([
  ['P', '0,5 × enküçük(1, iş sayısı ÷ 10) + 0,5 × enküçük(1, ciro ÷ 10000)'],
  ['Yük', 'küpkök((1,6 × m²)³ + dakika³)'],
  ['Zorluk', '1 + 0,08 × ln(1 + (metre ÷ m²) ÷ 10)'],
  ['Müşteri', '1,15 − 0,45 × P'],
  ['Uzunİş', 'eğer(Yük > 30; (30 ÷ Yük)^(0,1 × P); 1)'],
  ['Açılış', '200 − 100 × P'],
  ['EnAz', '350 − 150 × P'],
  ['Fiyat', 'yukarıyuvarla(enbüyük(EnAz, Açılış + 3750 ÷ 60 × Yük × Zorluk × Müşteri × Uzunİş); 10)'],
]);

describe('fiyat stratejisi: istekteki örnek', () => {
  const job = { m2: 4, metre: 100, dakika: 28.57 };
  it('yeni müşteri 2.470 TL, düzenli müşteri 1.490 TL', () => {
    expect(run(SAMPLE, { ...job, 'is sayisi': 0, ciro: 0 })).toMatchObject({ ok: true, price: 2470 });
    expect(run(SAMPLE, { ...job, 'is sayisi': 10, ciro: 10000 })).toMatchObject({ ok: true, price: 1490 });
  });
  it('her adımın sonucu döner, son adım fiyattır', () => {
    const r = run(SAMPLE, { ...job, 'is sayisi': 10, ciro: 10000 });
    if (!r.ok) throw new Error(r.message);
    expect(r.steps.map((s) => s.name)).toEqual(['P', 'Yük', 'Zorluk', 'Müşteri', 'Uzunİş', 'Açılış', 'EnAz', 'Fiyat']);
    expect(r.steps[0].value).toBe(1);
    expect(r.steps[3].value).toBeCloseTo(0.7);
  });
  it('uzun işte koşulun öbür yolu', () => {
    const r = run(SAMPLE, { m2: 4, metre: 100, dakika: 240, 'is sayisi': 10, ciro: 10000 });
    if (!r.ok) throw new Error(r.message);
    expect(r.steps[4].value).toBeCloseTo((30 / r.steps[1].value) ** 0.1);
  });
});

describe('formül yazımı', () => {
  it('öncelik, üs, kök, logaritma', () => {
    expect(calc('2 + 3 * 4')).toBe(14);
    expect(calc('10 + -2^2')).toBe(6);
    expect(calc('2^3^2')).toBe(512);
    expect(calc('(1+2)²')).toBe(9);
    expect(calc('karekök(9) + kök(8; 3) + küpkök(-27)')).toBe(2);
    expect(calc('ln(1)')).toBe(0);
    expect(calc('üs(2; 10)')).toBe(1024);
  });
  it('ondalık virgül ve değer ayırma', () => {
    expect(calc('enküçük(0,5, 1)')).toBe(0.5);
    expect(calc('enbüyük(0,5; 1,25)')).toBe(1.25);
    expect(problem('enbüyük(1,2,3)')).toContain('binlik');
    expect(problem('10.000 + 1')).toContain('belirsiz');
    expect(calc('0.125 * 8')).toBe(1);
  });
  it('koşul, ve/veya/değil, seçenek karşılaştırma', () => {
    const extra: Partial<StrategyDefinition> = {
      inputs: [
        { name: 'Yüzey', type: 'select', options: ['Mat', 'Parlak'], default: 'Mat', required: false },
        { name: 'Acil', type: 'bool', default: true, required: false },
      ],
    };
    expect(calc('eğer(yüzey = "PARLAK"; 2; 1)', {}, extra)).toBe(1);
    expect(calc('eğer(acil ve değil(m² > 5) veya 1 > 2; 1,5; 1)', { m2: 4 }, extra)).toBe(1.5);
    expect(calc('eğer(m² > 0; 10 ÷ m²; 7)', { m2: 0 })).toBe(7);
  });
  it('yuvarlama: kata yukarı, kayan nokta artığı üst kata taşımaz', () => {
    expect(calc('yukarıyuvarla(1481; 10)')).toBe(1490);
    expect(calc('yukarıyuvarla(1490; 10)')).toBe(1490);
    expect(calc('yukarıyuvarla((0,1 + 0,2) * 100; 10)')).toBe(30);
    expect(calc('yuvarla(2,345; 2)')).toBe(2.35);
    expect(calc('aşağıyuvarla(19,9; 5)')).toBe(15);
  });
  it('ad: boşluklu, büyük/küçük ve Türkçe harf farkı yok; üs işareti adla karışmaz', () => {
    const extra: Partial<StrategyDefinition> = { constants: [{ name: 'Saat ücreti', value: 60 }, { name: 'Yük', value: 3 }, { name: 'Yük2', value: 100 }] };
    expect(calc('SAAT  ÜCRETİ / 60', {}, extra)).toBe(1);
    expect(calc('yük²', {}, extra)).toBe(9);
    expect(calc('yük2', {}, extra)).toBe(100);
    expect(calc('M2 + m²', { m2: 2 })).toBe(4);
    expect(calc('kesim metresi + metre', { metre: 2 })).toBe(4);
  });
});

describe('hatalı formül kaydedilmez, nedeni yazar', () => {
  it.each([
    ['', 'boş'],
    ['2 +', 'yarım'],
    ['(2 + 3', 'kapanmamış'],
    ['2 + 3)', 'Fazladan'],
    ['fiyatım * 2', '“fiyatım” tanımlı değil'],
    ['2 m²', 'işlem işareti eksik'],
    ['3 x 4', 'çarpma için'],
    ['%20', 'yüzde 20'],
    ['eğer(1 > 0; 5)', 'üç bölüm'],
    ['eğer(1; 5; 6)', 'evet/hayır bekleniyor'],
    ['malzeme + 1', 'yazı verilmiş'],
    ['malzeme = 3', 'karşılaştırılamaz'],
    ['m² > 3', 'sonucu sayı olmalı'],
    ['enküçük(5)', 'en az 2'],
    ['ln()', 'içi boş'],
    ['1 < 2 < 3', 'art arda'],
  ])('%s', (formula, text) => {
    expect(problem(formula)).toContain(text);
  });
  it('sonraki adım ve adımın kendisi kullanılamaz', () => {
    const r = compileStrategy(def([['A', 'B + 1'], ['B', '2']]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems).toEqual([{ where: 'step', index: 0, message: expect.stringContaining('henüz hesaplanmadı') }]);
    expect(compileStrategy(def([['A', 'A + 1']])).ok).toBe(false);
  });
  it('aynı ad, sistem adı ve formül sözcüğü ad olamaz', () => {
    const bad = (name: string) => compileStrategy(def([['Fiyat', '1']], { constants: [{ name, value: 1 }] })).ok;
    for (const n of ['fıyat', 'm2', 'Ciro', 'İş Sayısı', 'eğer', 'LN', 'a ve b', '1a', 'a-b', '']) expect(bad(n)).toBe(false);
    expect(bad('Saat ücreti')).toBe(true);
  });
  it('zorunlu olmayan girdi varsayılansız kaydedilmez', () => {
    const r = compileStrategy(def([['Fiyat', '1']], { inputs: [{ name: 'Kat', type: 'number', required: false }] }));
    expect(r.ok).toBe(false);
  });
});

describe('güvenlik', () => {
  it.each(['constructor', '__proto__', 'process.exit()', 'this', 'require("fs")', '[1]', '`a`', 'a=>1', '{}', 'globalThis.x', 'toString(1)', 'hasOwnProperty(1)', '1;2'])('%s reddedilir', (f) => {
    expect(problem(f)).not.toBe('');
  });
  it('çok iç içe formül yığını taşırmaz', () => {
    expect(problem('('.repeat(240) + '1' + ')'.repeat(240))).toContain('iç içe');
    expect(problem('-'.repeat(400) + '1')).toContain('iç içe');
    expect(problem('1+'.repeat(300) + '1')).toContain('500');
  });
  it('dev sayı sonsuza gitmez', () => {
    expect(run(def([['Fiyat', '9^999']]))).toMatchObject({ ok: false, message: expect.stringContaining('“Fiyat” adımı') });
  });
  it('yabancı alanlar tanıma girmez', () => {
    const d = cleanDefinition({ ...SAMPLE, customerId: 'x', steps: [{ name: 'a', formula: '1', quote: 5 }], constants: [{ name: 'k', value: '3', ciro: 9 }], inputs: [] });
    expect(d).toEqual({ days: 90, constants: [{ name: 'k', value: 3, unit: null, note: null }], inputs: [], steps: [{ name: 'a', formula: '1' }] });
  });
});

describe('girdiler', () => {
  it('eksik sistem değeri 0 sayılmaz, sorulur; yazılınca elle girilmiş sayılır', () => {
    const d = def([['Fiyat', 'm² + metre']]);
    expect(run(d, { m2: 4 })).toMatchObject({ ok: false, missing: [{ key: 'metre', system: true }] });
    expect(run(d, { m2: 4 }, { metre: '' })).toMatchObject({ ok: false });
    expect(run(d, { m2: 4 }, { metre: '2,5' })).toMatchObject({ ok: true, price: 6.5, inputs: [{ key: 'm2', source: 'system' }, { key: 'metre', source: 'manual' }] });
    // sistemde değer varsa elle gönderilen yok sayılır
    expect(run(d, { m2: 4, metre: 1 }, { metre: 99 })).toMatchObject({ price: 5 });
  });
  it('kullanılmayan sistem girdisi sorulmaz', () => {
    expect(run(def([['Fiyat', '5']]))).toMatchObject({ ok: true, inputs: [] });
  });
  it('elle girilen: zorunlu sorulur, seçmeli varsayılanı kullanır, yanlış tür uyarır', () => {
    const d = def([['Fiyat', 'kat * eğer(acil; 2; 1)']], {
      inputs: [{ name: 'Kat', type: 'number', required: true, default: 1 }, { name: 'Acil', type: 'bool', required: false, default: false }],
    });
    expect(run(d)).toMatchObject({ ok: false, missing: [{ key: 'kat', default: 1 }] });
    expect(run(d, {}, { kat: 3 })).toMatchObject({ price: 3, inputs: [{ source: 'manual' }, { source: 'default' }] });
    expect(run(d, {}, { kat: 3, acil: true })).toMatchObject({ price: 6 });
    expect(run(d, {}, { kat: 'üç' })).toMatchObject({ ok: false, message: expect.stringContaining('sayı yazın') });
  });
  it('sıfıra bölme ve eksi fiyat açık söylenir', () => {
    expect(run(def([['Oran', 'metre / m²'], ['Fiyat', 'Oran']]), { m2: 0, metre: 1 })).toMatchObject({ message: '“Oran” adımı: Sıfıra bölünüyor.', failedStep: 0 });
    expect(run(def([['Fiyat', '1 - 5']]))).toMatchObject({ ok: false, message: expect.stringContaining('eksi') });
  });
});
