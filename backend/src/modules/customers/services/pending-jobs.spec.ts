import { EntityManager } from 'typeorm';
import { loadPendingJobs, publicPending } from './pending-jobs';

const job = (over: object) => ({
  id: 'j1', processedAt: new Date('2026-07-20T10:00:00Z'), status: 'pending', quantity: 2, processingType: 'Lazer kesim',
  computedAreaSqm: 1.5, unitPrice: 100, totalCost: 150, baseTotalCost: 150, quoteId: null, notes: null, ...over,
});
const managerOf = (jobs: object[]) => {
  const find = jest.fn().mockResolvedValueOnce(jobs).mockResolvedValueOnce([{ id: 'q1', quoteNo: 'TKF-1' }]);
  return { find, m: { find } as unknown as EntityManager };
};

describe('bekleyen işler', () => {
  it('yalnız borcu yazılmamış açık işleri ister; toplam ve teklif no verir, sıfır tutarlıyı atar', async () => {
    const { find, m } = managerOf([job({}), job({ id: 'j2', quoteId: 'q1', baseTotalCost: 49.99, status: 'in_progress' }), job({ id: 'j3', baseTotalCost: 0 })]);
    const r = await loadPendingJobs(m, 'c1');
    expect(find.mock.calls[0][1].where).toMatchObject({ customerId: 'c1', isBilled: false, billOnCompletion: true });
    expect(r.total).toBe(199.99);
    expect(r.rows.map((x) => [x.id, x.quoteNo, x.inProgress])).toEqual([['j1', null, false], ['j2', 'TKF-1', true]]);
  });

  it('"Yalnız toplam" düzeyinde m² ve birim fiyat yazmaz', async () => {
    const r = await loadPendingJobs(managerOf([job({})]).m, 'c1', 'total');
    expect(r.rows[0].text).not.toMatch(/m²|×/);
  });

  it('müşteriye giden biçimde iş kimliği yoktur', () => {
    const p = publicPending({ total: 1, rows: [{ id: 'x', date: '2026-07-20', text: 'a', quoteNo: null, inProgress: false, amount: 1 }] });
    expect(p.rows[0]).not.toHaveProperty('id');
  });
});
