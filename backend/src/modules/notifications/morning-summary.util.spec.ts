import { buildMorningSummary, cutFits, plateText } from './morning-summary.util';

describe('Sabah özeti', () => {
  const base = {
    business: 'Acme Reklam',
    date: new Date('2026-10-25T05:00:00Z'),
    timeZone: 'Europe/Istanbul',
    jobs: [],
    needs: [],
    low: [],
    quotes: [],
  };

  it('boş günde bekleyen iş olmadığını söyler', () => {
    const t = buildMorningSummary(base);
    expect(t).toContain('Günaydın — 25.10.2026 Pazar');
    expect(t).toContain('Bekleyen iş yok.');
    expect(t).not.toContain('Gereken plakalar');
  });

  it('vadesi gelen tedarikçi ödemelerini gününe göre yazar; yoksa bölüm çıkmaz', () => {
    const due = (supplier: string, date: string, currency = 'TRY') => ({ supplier, date, amount: 18000, currency });
    const t = buildMorningSummary({
      ...base,
      dues: [due('Akpolimer', '2026-10-22'), due('Doğru', '2026-10-25'), due('Yeni', '2026-10-26', 'USD'), due('Son', '2026-10-30')],
    });
    expect(t).toContain('🏭 Tedarikçi ödemeleri (4)\n• Akpolimer — 18.000,00 TRY · 22.10.2026, 3 gün gecikti\n• Doğru — 18.000,00 TRY · 25.10.2026, bugün');
    expect(t).toContain('• Yeni — 18.000,00 USD · 26.10.2026, yarın\n• Son — 18.000,00 TRY · 30.10.2026, 5 gün kaldı\n');
    expect(buildMorningSummary({ ...base, dues: [] })).not.toContain('Tedarikçi');
  });

  it('işleri makineye göre gruplar, eksik stoğu işaretler', () => {
    const t = buildMorningSummary({
      ...base,
      jobs: [
        {
          machine: 'CNC',
          customer: 'Öztürk',
          plate: 'Pleksi 2.8mm',
          quantity: 2,
          minutes: 30,
        },
        { machine: null, customer: null, plate: 'Dekota 5mm', quantity: 1 },
        {
          machine: 'CNC',
          customer: 'Mavi',
          plate: 'Pleksi 3mm',
          quantity: 1,
          minutes: 45,
        },
      ],
      needs: [
        { plate: 'Pleksi 2.8mm', needed: 2, inStock: 3 },
        { plate: 'Kompozit 4mm', needed: 3, inStock: 1 },
      ],
      low: [{ plate: 'Pleksi 5mm Siyah', inStock: 1, reorderLevel: 2 }],
      quotes: [
        {
          quoteNo: 'TKF-2026-0012',
          customer: 'Öztürk',
          total: 1250,
          currency: 'TRY',
        },
      ],
    });
    expect(t).toContain('Bekleyen işler (3) · toplam 75 dk');
    expect(t).toMatch(
      /CNC \(2\)\n• Öztürk — Pleksi 2\.8mm ×2 · 30 dk\n• Mavi — Pleksi 3mm ×1 · 45 dk/,
    );
    expect(t).toContain('Makinesiz (1)\n• Dekota 5mm ×1');
    expect(t).toContain('• Pleksi 2.8mm — 2 gerekli, stokta 3\n');
    expect(t).toContain('• Kompozit 4mm — 3 gerekli, stokta 1 ⚠️ 2 eksik');
    expect(t).toContain('• Pleksi 5mm Siyah — 1 (sipariş seviyesi 2)');
    expect(t).toContain('• TKF-2026-0012 · Öztürk · 1.250,00 TRY');
  });

  it('Telegram sınırını aşmaz', () => {
    const jobs = Array.from({ length: 300 }, (_, i) => ({
      machine: 'CNC',
      customer: `Müşteri ${i}`,
      plate: 'Pleksi 2.8mm Akpolimer Dökme Beyaz 1220x2440',
      quantity: 1,
    }));
    const needs = Array.from({ length: 300 }, (_, i) => ({
      plate: `Malzeme ${i} uzun bir ad ile`,
      needed: 2,
      inStock: 0,
    }));
    const t = buildMorningSummary({ ...base, jobs, needs });
    expect(t.length).toBeLessThanOrEqual(3902);
    expect(t).toContain('… ve 275 iş daha');
  });

  it('plaka adı tür, kalınlık, marka, varyant, renk ve ebattan', () => {
    expect(
      plateText({
        name: 'x',
        brand: 'Akpolimer',
        variant: 'Dökme',
        color: 'Beyaz',
        thicknessMm: '2.80',
        widthMm: '1220.00',
        heightMm: '2440.00',
        template: { category: { name: 'Pleksi' } },
      }),
    ).toBe('Pleksi 2.8mm Akpolimer Dökme Beyaz 1220x2440');
    expect(plateText(null)).toBe('Malzeme');
  });
});

describe('Sabah özeti ekleri', () => {
  it('dünün cirosu, bekleyen teklifler ve tekrarlayan işler', () => {
    const t = buildMorningSummary({
      business: 'X',
      date: new Date('2026-12-16T06:00:00Z'),
      timeZone: 'Europe/Istanbul',
      jobs: [],
      needs: [],
      low: [],
      quotes: [],
      yesterday: { collected: 500, turnover: 1250.5, currency: 'TRY' },
      waitingQuotes: 3,
      recurringToday: 2,
    });
    expect(t).toContain('💰 Dün: ciro 1.250,50 TRY · tahsilat 500,00 TRY');
    expect(t).toContain('⏳ Müşteri yanıtı bekleyen teklif: 3');
    expect(t).toContain('🔁 Bugün kuyruğa düşen tekrarlayan iş: 2');
  });
});

describe('Sabah özetinde söz verilen gün', () => {
  const base = { business: 'X', date: new Date('2026-12-15T22:30:00Z'), timeZone: 'Europe/Istanbul', needs: [], low: [], quotes: [] };
  const job = (customer: string | null, plate: string, promisedDate: string | null) => ({ machine: null, customer, plate, quantity: 1, promisedDate });

  // Türkiye'de 16.12.2026 01:30: gün Türkiye takvimine göre sayılır.
  it('en çok geciken önce; bugünkü ayrı; günü gelmemiş ve yazılmamış iş bölümlerde yok', () => {
    const t = buildMorningSummary({
      ...base,
      jobs: [
        job('Şahin Tabela', 'Totem', '2026-12-15'),
        job(null, 'Afiş', '2026-12-13'),
        job('Mavi', 'Folyo', '2026-12-16'),
        job('Mavi', 'Branda', '2026-12-17'),
        job('Mavi', 'Kutu harf', null),
      ],
    });
    expect(t).toContain('🔴 Geciken işler (2)\n• Afiş ×1 · 3 gün gecikti\n• Şahin Tabela — Totem ×1 · 1 gün gecikti\n\n📅 Bugün yetişecek işler (1)\n• Mavi — Folyo ×1\n\n🛠 Bekleyen işler (5)');
  });

  it('gün yazılmamışsa özet eskisi gibidir', () => {
    const t = buildMorningSummary({ ...base, jobs: [job('Mavi', 'Folyo', null)] });
    expect(t).not.toMatch(/Geciken|Bugün yetişecek/);
  });

  it('çok gecikmede ilk 10 iş yazılır, kalanı sayıyla', () => {
    const t = buildMorningSummary({ ...base, jobs: Array.from({ length: 14 }, (_, i) => job(null, `İş ${i}`, '2026-12-01')) });
    expect(t).toContain('🔴 Geciken işler (14)');
    expect(t).toContain('… ve 4 geciken iş daha');
  });

  it('uzun malzeme listesi azalan stoğu ve teklifleri mesajdan düşürmez', () => {
    const long = Array.from({ length: 80 }, (_, i) => `Pleksi 2.8mm Akpolimer Dökme Beyaz 1220x2440 no ${i}`);
    const t = buildMorningSummary({
      ...base,
      jobs: long.map((p) => job('Uzun Müşteri Adı Reklam Ltd.', p, '2026-12-01')),
      needs: long.map((plate) => ({ plate, needed: 2, inStock: 0 })),
      low: long.map((plate) => ({ plate, inStock: 1, reorderLevel: 2 })),
      quotes: long.map((_, i) => ({ quoteNo: `TKF-2026-${i}`, customer: 'Uzun Müşteri Adı Reklam Ltd.', total: 12500, currency: 'TRY' })),
      waitingQuotes: 3,
    });
    expect(t.length).toBeLessThanOrEqual(3902);
    for (const x of ['🔴', '🛠', '📦', '📉', '📄 Onaylı, işe dönüşmemiş teklifler (80)', '⏳']) expect(t).toContain(x);
  });
});

describe('Sabah özetinde gereken malzeme', () => {
  it('rulo metreyle, tabaka parça sayısı yazılmadan', () => {
    const t = buildMorningSummary({
      business: 'X', date: new Date('2026-10-25T05:00:00Z'), timeZone: 'Europe/Istanbul', quotes: [],
      jobs: [{ machine: null, customer: null, plate: 'Şerit', quantity: 12, unit: 'm' }, { machine: null, customer: null, plate: 'Vida', quantity: 3, unit: 'adet' }],
      needs: [
        { plate: 'Şerit', needed: 10, inStock: 6, unit: 'm' },
        { plate: 'Levha', needed: 1, inStock: 1, sheet: 'ok' },
        { plate: 'Küçük', needed: 1, inStock: 0, sheet: 'small' },
      ],
      low: [{ plate: 'Bant', inStock: 4.5, reorderLevel: 5, unit: 'm' }],
    });
    expect(t).toContain('• Şerit ×12 m\n');
    expect(t).toContain('• Vida ×3\n');
    expect(t).toContain('• Şerit — 10 m gerekli, stokta 6 m ⚠️ 4 m eksik');
    expect(t).toContain('• Levha — tabaka stokta\n');
    expect(t).toContain('• Küçük — tabaka stokta, kesilecek ölçü sığmıyor ⚠️');
    expect(t).toContain('• Bant — 4,5 m (sipariş seviyesi 5)');
  });

  it('yalnız kesin sığmayan kesim uyarılır', () => {
    const sheet = { widthMm: '2000.00', heightMm: '1000.00' };
    expect(cutFits(sheet, { widthMm: 100, heightMm: 100, quantity: 10 })).toBe(true);
    expect(cutFits(sheet, { widthMm: 1000, heightMm: 2000, quantity: 1 })).toBe(true); // çevrilir
    expect(cutFits(sheet, { widthMm: null, heightMm: null, quantity: 5 })).toBe(true);
    expect(cutFits(sheet, { widthMm: 1200, heightMm: 1200, quantity: 1 })).toBe(false);
    expect(cutFits(sheet, { widthMm: 1000, heightMm: 1000, quantity: 3 })).toBe(false);
  });
});
