import { openDues, StatementRow, supplierBalances, withRunningBalance } from './supplier-balance';

const d = (amount: number, dueDate: string | null = null, currency = 'TRY') => ({ amount, dueDate, currency });

describe('tedarikçi borcu', () => {
  it('defterdeki örnek: 30.000 borç, 12.000 ödeme → 18.000, vade 9 Şubat', () => {
    expect(supplierBalances([d(30000, '2026-02-09')], [])).toEqual([{ currency: 'TRY', balance: 30000, nextDue: { date: '2026-02-09', amount: 30000 } }]);
    expect(supplierBalances([d(30000, '2026-02-09')], [{ currency: 'TRY', amount: 12000 }])).toEqual([
      { currency: 'TRY', balance: 18000, nextDue: { date: '2026-02-09', amount: 18000 } },
    ]);
  });

  it('ödeme en eski vadeden düşer; kapanan vade bir daha gösterilmez, vadesiz borç sona kalır', () => {
    const debts = [d(500), d(100.1, '2026-03-01'), d(200.2, '2026-02-01'), d(50, '2026-03-01')];
    expect(supplierBalances(debts, [{ currency: 'TRY', amount: 200.2 }])[0]).toEqual({
      currency: 'TRY', balance: 650.1, nextDue: { date: '2026-03-01', amount: 150.1 },
    });
    expect(supplierBalances(debts, [{ currency: 'TRY', amount: 400 }])[0]).toMatchObject({ balance: 450.3, nextDue: null });
  });

  it('para birimleri karışmaz; fazla ödeme eksi görünür', () => {
    expect(supplierBalances([d(100, null, 'USD')], [{ currency: 'TRY', amount: 40 }])).toEqual([
      { currency: 'TRY', balance: -40, nextDue: null },
      { currency: 'USD', balance: 100, nextDue: null },
    ]);
  });

  it('ödeme önce açılış borcundan düşer; açılışın vadesi yoktur', () => {
    const debts = [d(300, '2026-02-01'), { ...d(1000), opening: true }];
    expect(supplierBalances(debts, [{ currency: 'TRY', amount: 1100 }])).toEqual([
      { currency: 'TRY', balance: 200, nextDue: { date: '2026-02-01', amount: 200 } },
    ]);
  });

  it('açık vadeler: aynı gün toplanır, ödenen kısım en eskiden düşer, vadesiz borç listelenmez', () => {
    const debts = [d(50, '2026-03-01'), d(500), d(200, '2026-02-01'), d(100, '2026-03-01')];
    expect(openDues(debts, 120)).toEqual([{ date: '2026-02-01', amount: 80 }, { date: '2026-03-01', amount: 150 }]);
    expect(openDues(debts, 1000)).toEqual([]);
  });

  it('ekstre: kalan borç satır satır, en yeni üstte; borç yazılmayan alım kalanı değiştirmez', () => {
    const at = new Date('2026-01-01');
    const row = (id: string, kind: StatementRow['kind'], day: string, amount: number, x: Partial<StatementRow> = {}): StatementRow =>
      ({ id, kind, day, amount, currency: 'TRY', note: null, createdAt: at, ...x });
    const out = withRunningBalance([
      row('ödeme', 'payment', '2026-01-10', 12000),
      row('alım', 'purchase', '2026-01-10', 30000, { onCredit: true }),
      row('peşin', 'purchase', '2026-01-11', 500, { onCredit: false }),
      row('dolar', 'purchase', '2026-01-12', 100, { onCredit: true, currency: 'USD' }),
      row('açılış', 'opening', '2026-01-01', 5000),
    ]);
    expect(out.map((r) => [r.id, r.balance])).toEqual([['dolar', 100], ['peşin', 23000], ['ödeme', 23000], ['alım', 35000], ['açılış', 5000]]);
  });
});
