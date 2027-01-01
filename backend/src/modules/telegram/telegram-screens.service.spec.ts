import { TelegramScreensService } from './telegram-screens.service';
import { TelegramSessionService } from './telegram-session.service';

/** Borç kapatma: eski mesajdaki düğmeler, borç bu arada kapanmışken yanlış tahsilat yazdırmamalı. */
describe('TelegramScreensService — borç kapatma', () => {
  const CHAT = 1;

  function build(currentBalance: number) {
    const sessions = new TelegramSessionService();
    const customers = { findOne: jest.fn(async () => ({ id: 'c1', name: 'Ahmet', currentBalance })) };
    const payments = { create: jest.fn(async () => ({ currentBalance: 0 })), previewAllocations: jest.fn(async () => []) };
    const currency = { total: jest.fn(async (b: Record<string, number>) => Object.values(b).reduce((s, v) => s + v, 0)) };
    const none = {} as never;
    const categories = { findAll: jest.fn(async () => Array.from({ length: 15 }, (_, i) => ({ id: `k${i}`, name: `Tür ${i}` }))) };
    const screens = new TelegramScreensService(
      customers as never, payments as never, none, categories as never, none, none, none, none, none, sessions, none, none, currency as never,
    );
    return { screens, sessions, payments };
  }
  const buttons = (s: { keyboard: { data: string }[][] }) => s.keyboard.flat().map((b) => b.data);

  it.each([0, -500])('borcu olmayan müşteride (%s) kapatma seçenekleri çıkmaz', async (balance) => {
    const { screens } = build(balance);
    const s = await screens.settlePrompt(CHAT, 'c1');
    expect(s.text).toContain('borcu yok');
    expect(buttons(s)).toEqual(['cst:c1']);
  });

  it('borcu olan müşteride seçenekler çıkar', async () => {
    const { screens } = build(500);
    expect(buttons(await screens.settlePrompt(CHAT, 'c1'))).toEqual(['setfull', 'setpart', 'setfree', 'cst:c1']);
  });

  it('kapatma kaydedilirken borcun hâlâ durduğu doğrulanır; düz tahsilatta aranmaz', async () => {
    const { screens, sessions, payments } = build(500);
    sessions.patch(CHAT, { data: { customerId: 'c1', amount: '500', method: 'card', closeDebt: '1' } });
    await screens.paymentSave(CHAT);
    expect(payments.create).toHaveBeenLastCalledWith('c1', expect.objectContaining({ closeDebt: true }), { requireDebt: true });
    sessions.patch(CHAT, { data: { customerId: 'c1', amount: '500', method: 'card' } });
    await screens.paymentSave(CHAT);
    expect(payments.create).toHaveBeenLastCalledWith('c1', expect.objectContaining({ closeDebt: false }), { requireDebt: false });
  });

  it('stok menüsü bütün türleri gösterir', async () => {
    const { screens } = build(0);
    expect(buttons(await screens.stockMenu()).filter((d) => d.startsWith('stk:c:'))).toHaveLength(15);
  });
});
