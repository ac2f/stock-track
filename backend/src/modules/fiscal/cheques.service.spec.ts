import { BadRequestException } from '@nestjs/common';
import { ShopContext } from '../../common/shop/shop-context';
import { ChequesService } from './cheques.service';
import { CHEQUE_TRANSITIONS } from './entities/cheque.entity';

const inShop = <T>(fn: () => Promise<T>) => ShopContext.forShop('11111111-1111-4111-8111-111111111111', fn);

function build(existing: Record<string, unknown> | null) {
  const applyDebit = jest.fn(async () => 0);
  const applyCredit = jest.fn(async () => 0);
  const saved: unknown[] = [];
  const manager = {
    query: jest.fn(async () => []),
    findOne: jest.fn(async () => existing),
    save: jest.fn(async (e: unknown) => {
      saved.push(e);
      return e;
    }),
    create: jest.fn((_t: unknown, d: Record<string, unknown>) => ({
      id: 'ch-1',
      ...d,
    })),
  };
  const dataSource = {
    transaction: jest.fn((fn: (m: unknown) => unknown) => fn(manager)),
  };
  const service = new ChequesService(
    {} as never,
    dataSource as never,
    { findOne: jest.fn(async () => ({ id: 'c1' })) } as never,
    {
      applyDebit,
      applyCredit,
      removeBySource: jest.fn(),
      recomputeBalances: jest.fn(),
    } as never,
  );
  return { service, applyDebit, applyCredit, saved };
}

describe('Çek/senet portföyü', () => {
  it('evrak alınınca müşteri alacaklanır (borç düşer)', async () => {
    const { service, applyCredit } = build(null);
    const c = await service.create({
      customerId: 'c1',
      kind: 'cheque',
      serialNo: ' 123456 ',
      amount: 2500,
      dueDate: '2026-06-01',
      receivedDate: '2026-03-01',
    });
    expect(c.serialNo).toBe('123456');
    expect(c.status).toBe('in_portfolio');
    expect(applyCredit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ customerId: 'c1', amount: 2500 }),
    );
  });

  it('senedin vadesi alınış gününden önce olamaz', async () => {
    const { service } = build(null);
    await expect(
      service.create({
        customerId: 'c1',
        kind: 'note',
        serialNo: 'S1',
        amount: 10,
        dueDate: '2026-01-01',
        receivedDate: '2026-03-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('karşılıksız çıkınca müşteri aynı tutarla yeniden borçlanır', async () => {
    const { service, applyDebit } = build({
      id: 'ch-1',
      customerId: 'c1',
      status: 'in_portfolio',
      amount: 2500,
      kind: 'cheque',
      serialNo: '1',
    });
    const r = await inShop(() => service.setStatus('ch-1', { status: 'bounced' }));
    expect(r.status).toBe('bounced');
    expect(applyDebit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ customerId: 'c1', amount: 2500 }),
    );
  });

  it('tahsil ve ciro cariyi değiştirmez', async () => {
    const a = build({
      id: 'ch-1',
      customerId: 'c1',
      status: 'in_portfolio',
      amount: 10,
      kind: 'cheque',
      serialNo: '1',
    });
    await inShop(() => a.service.setStatus('ch-1', { status: 'collected' }));
    expect(a.applyDebit).not.toHaveBeenCalled();
    const b = build({
      id: 'ch-1',
      customerId: 'c1',
      status: 'in_portfolio',
      amount: 10,
      kind: 'cheque',
      serialNo: '1',
    });
    await inShop(() => b.service.setStatus('ch-1', {
      status: 'endorsed',
      endorsedTo: 'Tedarikçi A.Ş.',
    }));
    expect(b.applyDebit).not.toHaveBeenCalled();
  });

  it('ciroda kime ciro edildiği zorunlu; geçersiz geçiş reddedilir', async () => {
    const { service } = build({
      id: 'ch-1',
      customerId: 'c1',
      status: 'in_portfolio',
      amount: 10,
      kind: 'cheque',
      serialNo: '1',
    });
    await expect(inShop(() => service.setStatus('ch-1', { status: 'endorsed' }))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const done = build({
      id: 'ch-1',
      customerId: 'c1',
      status: 'collected',
      amount: 10,
      kind: 'cheque',
      serialNo: '1',
    });
    await expect(inShop(() => done.service.setStatus('ch-1', { status: 'bounced' }))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('geçiş tablosu: tahsil ve karşılıksız son durumdur', () => {
    expect(CHEQUE_TRANSITIONS.collected).toEqual([]);
    expect(CHEQUE_TRANSITIONS.bounced).toEqual([]);
    expect(CHEQUE_TRANSITIONS.in_portfolio).toEqual(['collected', 'endorsed', 'bounced']);
  });

  it('geçersiz geçişte durum adları Türkçe yazılır', async () => {
    const { service } = build({ id: 'ch-1', status: 'collected', amount: 100, customerId: 'c1' });
    await expect(inShop(() => service.setStatus('ch-1', { status: 'bounced' }))).rejects.toThrow(
      '"Tahsil edildi" durumundaki evrak "Karşılıksız" durumuna geçirilemez.',
    );
  });
});
