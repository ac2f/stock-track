import {
  buildDailyRows,
  buildStatementDays,
  dailyTable,
  maskDetails,
  dayLabel,
  flattenStatement,
  lineText,
  splitLegacyDescription,
  textWithoutTag,
  statementDayOf,
  StatementEntryDetail,
  StatementLine,
} from './statement-view';
import { freeNameParts, plateParts, stripSizes } from './statement-details';

const line = (group: string, detail: string, amount: number, extra: Partial<StatementLine> = {}): StatementLine => ({
  kind: 'material',
  group,
  detail,
  amount,
  currency: 'TRY',
  ...extra,
});

const entry = (
  id: string,
  at: string,
  type: 'debit' | 'credit',
  sourceType: string,
  amount: number,
  balanceAfter: number,
  description = '',
) => ({ id, occurredAt: at, entryType: type, sourceType, amount, balanceAfter, description });

const quote = { id: 'q1', quoteNo: 'TKF-2026-0042', total: 14200, currency: 'TRY' };

describe('ekstre görünümü', () => {
  it('gün Türkiye saatine göre: UTC 22:30 ertesi gündür', () => {
    expect(statementDayOf('2026-12-11T22:30:00Z')).toBe('2026-12-12');
    expect(dayLabel('2026-12-12')).toBe('12.12.2026 Cumartesi');
  });

  it('aynı teklifin satışı ve işlemesi tek kutuda, kalemler malzeme türüne göre', () => {
    const entries = [
      entry('s1', '2026-12-12T08:00:00Z', 'debit', 'sale', 13970, 13970),
      entry('p1', '2026-12-12T09:00:00Z', 'debit', 'processing', 230, 14200),
      entry('s2', '2026-12-12T10:00:00Z', 'debit', 'sale', 1150, 15350),
      entry('pay', '2026-12-12T11:00:00Z', 'credit', 'payment', 2000, 13350, 'Nakit'),
    ];
    const details: Record<string, StatementEntryDetail> = {
      s1: {
        quote,
        lines: [
          line('Pleksi', 'Beyaz 3 mm', 4320),
          line('Alüminyum Kompozit', 'Gri 4 mm', 1020),
          line('Pleksi', 'Şeffaf 5 mm', 8630),
        ],
      },
      p1: { quote, lines: [line('Alüminyum Kompozit', '', 230, { kind: 'processing', title: 'Lazer kesim' })] },
      s2: { quote: null, lines: [line('Pleksi', 'Siyah 3 mm', 1150)] },
    };
    const days = buildStatementDays(entries, details);
    expect(days).toHaveLength(1);
    const [q, sales, pay] = days[0].blocks;
    expect(q.kind).toBe('quote');
    expect(q.entryIds).toEqual(['s1', 'p1']);
    expect(q.debit).toBe(14200);
    expect(q.groups.map((g) => g.group)).toEqual(['Pleksi', 'Alüminyum Kompozit']);
    expect(q.groups[0].lines.map((l) => l.detail)).toEqual(['Beyaz 3 mm', 'Şeffaf 5 mm']);
    expect(q.groups[1].lines.map((l) => l.kind)).toEqual(['material', 'processing']);
    expect(sales.kind).toBe('sales');
    expect(pay.kind).toBe('entry');
    expect(days[0].balances).toEqual({ TRY: 13350 });
  });

  it('günler ayrı; alacak (iptal/sahip payı) hareketleri gruplanmaz', () => {
    const entries = [
      entry('s1', '2026-12-12T08:00:00Z', 'debit', 'sale', 100, 100),
      entry('s1c', '2026-12-13T08:00:00Z', 'credit', 'sale', 100, 0, 'İptal'),
    ];
    const days = buildStatementDays(entries, { s1: { quote, lines: [line('Pleksi', '', 100)] }, s1c: { quote, lines: [line('Pleksi', '', 100)] } });
    expect(days.map((d) => d.date)).toEqual(['2026-12-12', '2026-12-13']);
    expect(days[1].blocks[0].kind).toBe('entry');
  });

  it('düz satırlar: gün, teklif başlığı toplamla, tür, kalem; eski açıklama parçalanır', () => {
    const entries = [
      entry('s1', '2026-12-12T08:00:00Z', 'debit', 'sale', 4320, 4320),
      entry('old', '2026-12-12T09:00:00Z', 'debit', 'sale', 50, 4370, 'Satış (Teklif TKF-1 → satış): A 1 m²; B 2 adet'),
    ];
    const details = { s1: { quote, lines: [line('Pleksi', 'Beyaz 3 mm', 4320, { size: '1500×1200', measure: 1.8, unit: 'm²', unitPrice: 2400 })] } };
    const rows = flattenStatement(
      { entries, details, hasEarlier: true, opening: { TRY: 10 }, lastSettledAt: null, scope: 'all' },
      { sale: 'Satış' },
      'TRY',
    );
    expect(rows.map((r) => r.style)).toEqual(['opening', 'day', 'block', 'group', 'line', 'entry', 'sub', 'sub']);
    expect(rows[2].text).toBe('Teklif TKF-2026-0042 · teklif toplamı 14.200,00 TRY');
    expect(rows[2].debit).toBe(4320);
    expect(rows[4].text).toBe('Malzeme: Beyaz 3 mm · 1500×1200 mm · 1,8 m² × 2.400,00');
    expect(rows.map((r) => r.tag)).toEqual([undefined, undefined, undefined, undefined, 'Malzeme', undefined, 'Malzeme', 'Malzeme']);
    expect(textWithoutTag(rows[4])).toBe('Beyaz 3 mm · 1500×1200 mm · 1,8 m² × 2.400,00');
    expect(textWithoutTag({ tag: 'İşleme', text: 'İşleme: Lazer kesim' })).toBe('Lazer kesim');
    expect(rows[4].lineAmount).toBe(4320);
    expect(rows[5].text).toBe('Satış (Teklif TKF-1 → satış)');
    expect(rows.slice(6).map((r) => r.text)).toEqual(['A 1 m²', 'B 2 adet']);
  });

  it('kalem metni: işleme, adet, döviz, not', () => {
    expect(
      lineText(
        line('Pleksi', '', 230, {
          kind: 'processing',
          title: 'Lazer kesim',
          pieces: 2,
          measure: 30,
          unit: 'dk',
          note: 'acil',
          currency: 'USD',
          unitPrice: 5,
        }),
        'TRY',
      ),
    ).toBe('İşleme: Lazer kesim · 2 adet · 30 dk × 5,00 USD — acil');
    expect(lineText(line('Pleksi', '', 10))).toBe('Malzeme: Pleksi');
  });

  it('tek parçalı açıklama bölünmez', () => {
    expect(splitLegacyDescription('Satış: A 1 m²')).toEqual({ head: 'Satış: A 1 m²', items: [] });
  });
});

describe('ekstre kalem adları', () => {
  it('addaki ebat kalıpları ayıklanır', () => {
    expect(stripSizes('Pleksi Akpolimer[Beyaz] 3.00x1500.00x3000.00')).toBe('Pleksi Akpolimer[Beyaz]');
    expect(stripSizes('Alüminyum Kompozit 1500×800 mm')).toBe('Alüminyum Kompozit');
    expect(stripSizes('Dekota (1220×2440 mm)')).toBe('Dekota');
  });

  it('stoklu malzeme: tür + marka/renk/kalınlık; basit kipte yalnız tür', () => {
    const plate = {
      name: 'x',
      brand: 'Akpolimer',
      color: 'Beyaz',
      colorCode: '101',
      thicknessMm: 3 as never,
      template: { category: { name: 'Pleksi' } },
    };
    expect(plateParts(plate as never, false)).toEqual({ group: 'Pleksi', detail: 'Akpolimer Beyaz 101 3 mm' });
    expect(plateParts(plate as never, true)).toEqual({ group: 'Pleksi', detail: '' });
  });

  it('serbest ad: ilk sözcük tür', () => {
    expect(freeNameParts('Branda 440 gr 2×3')).toEqual({ group: 'Branda', detail: '440 gr' });
  });
});

describe('ekstre ayrıntı düzeyi ve basit görünüm', () => {
  const details: Record<string, StatementEntryDetail> = {
    s1: {
      lines: [
        line('Pleksi', 'Beyaz 3 mm', 8640, { size: '1500×1200', pieces: 2, measure: 3.6, unit: 'm²', unitPrice: 2400 }),
        line('LED', '', 750, { measure: 3, unit: 'adet', unitPrice: 250 }),
      ],
    },
  };
  const texts = (d: 'total' | 'measure' | 'full') => maskDetails(details, d).s1.lines.map((l) => lineText(l));

  it('yalnız toplam, ölçü + toplam, tam', () => {
    expect(texts('total')).toEqual(['Malzeme: Beyaz 3 mm · 1500×1200 mm · 2 adet', 'Malzeme: LED · 3 adet']);
    expect(texts('measure')).toEqual(['Malzeme: Beyaz 3 mm · 1500×1200 mm · 2 adet · 3,6 m²', 'Malzeme: LED · 3 adet']);
    expect(texts('full')[0]).toContain('3,6 m² × 2.400,00');
    expect(details.s1.lines[0].unitPrice).toBe(2400);
  });

  it('gün gün: iş, tahsilat, indirim ve diğer ayrı; bakiye tutar', () => {
    const rows = buildDailyRows([
      entry('a', '2026-12-12T08:00:00Z', 'debit', 'sale', 14000, 14000),
      entry('b', '2026-12-12T09:00:00Z', 'debit', 'processing', 200, 14200),
      entry('c', '2026-12-15T08:00:00Z', 'credit', 'payment', 5000, 9200, 'Nakit tahsilat'),
      entry('d', '2026-12-15T09:00:00Z', 'credit', 'discount', 200, 9000, 'İndirim'),
      entry('e', '2026-12-15T10:00:00Z', 'credit', 'processing', 100, 8900, 'İşleme iptali #1'),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ date: '2026-12-12', workLabel: 'Satış ve işleme', work: 14200, paid: 0, balance: 14200 });
    expect(rows[1]).toMatchObject({ paidLabel: 'Nakit', paid: 5000, discount: 200, other: -100, balance: 8900 });
    let balance = 0;
    for (const r of rows) {
      balance += r.work + r.other - r.paid - r.discount;
      expect(balance).toBe(r.balance);
    }
    const t = dailyTable({ daily: rows, hasEarlier: false, opening: {} });
    expect(t.headers).toEqual(['Gün', 'Açıklama', 'Yapılan iş', 'Tahsilat', 'İndirim', 'Diğer', 'Bakiye']);
    expect(t.rows[1].amounts).toEqual([null, 5000, 200, -100, 8900]);
    expect(dailyTable({ daily: rows.slice(0, 1), hasEarlier: true, opening: { TRY: 50 } }).headers).toHaveLength(5);
  });

  it('iki birim: her satır kendi birimiyle, bakiyeler ayrı yürür', () => {
    const usd = (e: ReturnType<typeof entry>) => ({ ...e, currency: 'USD' });
    const entries = [
      entry('a', '2026-12-12T08:00:00Z', 'debit', 'sale', 5000, 5000),
      usd(entry('b', '2026-12-12T09:00:00Z', 'debit', 'sale', 1000, 1300)),
      usd(entry('c', '2026-12-13T09:00:00Z', 'credit', 'payment', 300, 1000, 'Nakit tahsilat')),
    ];
    const details = { a: { quote, lines: [line('Pleksi', '', 5000)] }, b: { quote, lines: [line('Pleksi', '', 1000, { currency: 'USD' })] } };
    const days = buildStatementDays(entries, details, { USD: 300 });
    expect(days.map((d) => d.balances)).toEqual([{ TRY: 5000, USD: 1300 }, { TRY: 5000, USD: 1000 }]);
    // Aynı teklife ait olsa da farklı birimler tek kutuda toplanmaz.
    expect(days[0].blocks.map((b) => [b.kind, b.currency, b.debit])).toEqual([['quote', 'TRY', 5000], ['quote', 'USD', 1000]]);
    const rows = flattenStatement({ entries, details, hasEarlier: true, opening: { USD: 300 }, lastSettledAt: null, scope: 'all' }, { payment: 'Ödeme' });
    expect(rows[0]).toMatchObject({ style: 'opening', currency: 'USD', balance: 300 });
    expect(rows[rows.length - 1]).toMatchObject({ style: 'entry', currency: 'USD', credit: 300, balance: 1000 });
    const daily = buildDailyRows(entries);
    expect(daily.map((r) => [r.date, r.currency, r.work, r.paid, r.balance])).toEqual([
      ['2026-12-12', 'TRY', 5000, 0, 5000],
      ['2026-12-12', 'USD', 1000, 0, 1300],
      ['2026-12-13', 'USD', 0, 300, 1000],
    ]);
    expect(dailyTable({ daily, hasEarlier: true, opening: { USD: 300 } }).rows[0]).toMatchObject({ currency: 'USD', amounts: [null, null, 300] });
  });
});
