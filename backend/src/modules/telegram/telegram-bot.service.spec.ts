import { BadRequestException } from '@nestjs/common';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramSessionService } from './telegram-session.service';

/**
 * Güvenlik kapısı: hiçbir komut, gönderen yetkili kullanıcı listesinde
 * doğrulanmadan işlenmez. Yalnızca /idx istisnadır — kimlik söyler, hiçbir
 * iş verisine dokunmaz (aksi halde kimse listeye eklenemezdi).
 */
describe('TelegramBotService — yetki doğrulaması', () => {
  const ALLOWED = 111;
  const STRANGER = 999;

  const SHOP_A = '00000000-0000-4000-8000-000000000001';
  const SHOP_B = '00000000-0000-4000-8000-000000000002';

  function buildBot(
    allowedIds: string[],
    linked: Record<string, { role: string; shops: { id: string; name: string; permissions: unknown; expired?: boolean }[] }> = {},
    realSessions?: TelegramSessionService,
  ) {
    const sent: { chatId: number; text: string }[] = [];
    const screensCalled: string[] = [];

    const api = {
      token: jest.fn(async () => 'BOT:1'),
      getUpdates: jest.fn(async () => []),
      sendMessage: jest.fn(async (chatId: number, text: string) => {
        sent.push({ chatId, text });
        return 1;
      }),
      editMessage: jest.fn(async () => undefined),
      answerCallback: jest.fn(async () => undefined),
    };

    // Her ekran çağrısı kaydedilir → yetkisiz kullanıcıda hiçbiri çalışmamalı.
    const screen = (name: string) => async () => {
      screensCalled.push(name);
      return { text: name, keyboard: [] };
    };
    const homeShops: unknown[] = [];
    const screens = {
      home: async (shops?: unknown) => {
        screensCalled.push('home');
        homeShops.push(shops);
        return { text: 'home', keyboard: [] };
      },
      paymentAmountPrompt: screen('paymentAmountPrompt'),
      stockMenu: screen('stockMenu'),
      help: screen('help'),
      cariPrompt: screen('cari'),
      customerCard: screen('customerCard'),
      customerResults: screen('customerResults'),
      topDebtors: screen('topDebtors'),
      paymentSave: screen('paymentSave'),
      settleFree: screen('settleFree'),
      settleFreeConfirm: screen('settleFreeConfirm'),
      ledgerPrompt: screen('ledgerPrompt'),
      ledgerSave: jest.fn(async (_chat: number, amount: number) => {
        screensCalled.push(`ledgerSave:${amount}`);
        return { text: 'ok', keyboard: [] };
      }),
    };

    const mockSessions = {
      actAs: jest.fn(),
      shopOf: jest.fn(() => undefined),
      setShop: jest.fn(),
      get: jest.fn(() => ({ data: {}, updatedAt: Date.now() })),
      patch: jest.fn(),
      reset: jest.fn(),
      clearAwaiting: jest.fn(),
      sweep: jest.fn(),
    };
    const sessions = (realSessions ?? mockSessions) as typeof mockSessions;

    const settings = {
      getAllowedUserIds: jest.fn(async () => allowedIds),
      isUserAllowed: jest.fn(async (id: number | string) =>
        allowedIds.includes(String(id)),
      ),
    };

    const shopAccess = {
      activeShops: jest.fn(async () => [
        { id: SHOP_A, name: 'Ana' },
        { id: SHOP_B, name: 'Şube' },
      ]),
      listFor: jest.fn(async (actor: { id: string }) =>
        linked[actor.id].shops.map((x) => ({ ...x, isActive: true, status: 'active', isAdmin: false })),
      ),
    };
    const users = {
      findByTelegramId: jest.fn(async (tg: string) =>
        linked[tg] ? { id: tg, role: linked[tg].role } : null,
      ),
    };

    const bot = new TelegramBotService(
      api as never,
      screens as never,
      sessions as never,
      settings as never,
      shopAccess as never,
      { get: jest.fn(() => true) } as never,
      users as never,
    );
    return { bot, api, sent, screens, screensCalled, settings, sessions, homeShops };
  }

  /** Özel bir olayı doğrudan işleyiciye verir (poll döngüsünü atlar). */
  const handle = (bot: TelegramBotService, update: unknown) =>
    (bot as unknown as { handle: (u: unknown) => Promise<void> }).handle(update);

  const message = (fromId: number, text: string) => ({
    update_id: 1,
    message: {
      message_id: 5,
      text,
      from: { id: fromId },
      chat: { id: -100, type: 'supergroup', title: 'Ofis' },
    },
  });

  const button = (fromId: number, data: string) => ({
    update_id: 2,
    callback_query: {
      id: 'cb1',
      data,
      from: { id: fromId },
      message: { message_id: 5, chat: { id: -100, type: 'supergroup' } },
    },
  });

  it('yetkisiz kullanıcının komutunu işlemez', async () => {
    const { bot, screensCalled, sent } = buildBot([String(ALLOWED)]);

    await handle(bot, message(STRANGER, '/menu'));

    expect(screensCalled).toEqual([]);
    expect(sent[0].text).toContain('Yetkiniz yok');
    // Kişi kendi kimliğini görür ki sahibi listeye ekleyebilsin.
    expect(sent[0].text).toContain(String(STRANGER));
  });

  it('yetkisiz kullanıcının DÜĞMESİNİ de işlemez', async () => {
    const { bot, api, screensCalled } = buildBot([String(ALLOWED)]);

    await handle(bot, button(STRANGER, 'rep:debt'));

    expect(screensCalled).toEqual([]);
    expect(api.answerCallback).toHaveBeenCalledWith('cb1', 'Yetkiniz yok.');
  });

  it('yetkili kullanıcının komutunu işler', async () => {
    const { bot, screensCalled } = buildBot([String(ALLOWED)]);

    await handle(bot, message(ALLOWED, '/menu'));

    expect(screensCalled).toEqual(['home']);
  });

  it('yetkili kullanıcının düğmesini işler', async () => {
    const { bot, screensCalled } = buildBot([String(ALLOWED)]);

    await handle(bot, button(ALLOWED, 'rep:debt'));

    expect(screensCalled).toEqual(['topDebtors']);
  });

  it('liste boşken hiç kimse yetkili değildir', async () => {
    const { bot, screensCalled, sent } = buildBot([]);

    await handle(bot, message(ALLOWED, '/menu'));

    expect(screensCalled).toEqual([]);
    expect(sent[0].text).toContain('Yetkili kullanıcı listesi boş');
  });

  it('/idx yetki istemez ama iş verisine de dokunmaz', async () => {
    const { bot, screensCalled, sent } = buildBot([]);

    await handle(bot, message(STRANGER, '/idx'));

    expect(screensCalled).toEqual([]);
    // Yalnızca kimlikler döner.
    expect(sent[0].text).toContain('-100');
    expect(sent[0].text).toContain(String(STRANGER));
    expect(sent[0].text).toContain('henüz yetkili değil');
  });

  it('yetkisiz kullanıcı için oturum durumu okunmaz (akış ilerlemez)', async () => {
    const { bot, screensCalled } = buildBot([String(ALLOWED)]);

    // Tutar girer gibi düz metin gönderir.
    await handle(bot, message(STRANGER, '1500'));

    expect(screensCalled).toEqual([]);
  });

  describe('hesabına Telegram kimliği yazılmış çalışan', () => {
    const WORKER = 222;
    const readOnly = {
      customers: { read: true, write: false },
      payments: { read: true, write: false },
      stock: { read: false, write: false },
      reports: { read: false, write: false },
    };

    it('yetkili listede olmasa da girer; yalnız üye olduğu dükkânı görür', async () => {
      const { bot, screensCalled, sessions, homeShops } = buildBot([], {
        [WORKER]: { role: 'employee', shops: [{ id: SHOP_B, name: 'Şube', permissions: readOnly }] },
      });
      await handle(bot, message(WORKER, '/menu'));
      expect(screensCalled).toEqual(['home']);
      expect(sessions.setShop).toHaveBeenCalledWith(-100, SHOP_B);
      // Ana menü dükkân satırını yalnız onun dükkânlarından kurar (tek → satır yok).
      expect(homeShops[0]).toEqual([{ id: SHOP_B, name: 'Şube', permissions: readOnly }]);
    });

    it('üye olmadığı dükkânı düğmeyle seçemez', async () => {
      const { bot, sessions } = buildBot([], {
        [WORKER]: { role: 'employee', shops: [{ id: SHOP_B, name: 'Şube', permissions: readOnly }] },
      });
      await handle(bot, button(WORKER, `shop:${SHOP_A}`));
      expect(sessions.setShop).not.toHaveBeenCalledWith(-100, SHOP_A);
      expect(sessions.setShop).toHaveBeenCalledWith(-100, SHOP_B);
    });

    it('izni olmayan işi yapamaz (tahsilat yazma, stok, yedek)', async () => {
      const { bot, screensCalled, api } = buildBot([], {
        [WORKER]: { role: 'employee', shops: [{ id: SHOP_B, name: 'Şube', permissions: readOnly }] },
      });
      await handle(bot, button(WORKER, 'pay:c1'));
      await handle(bot, button(WORKER, 'stk'));
      await handle(bot, button(WORKER, 'bkp'));
      expect(screensCalled).toEqual([]);
      const texts = (api.editMessage.mock.calls as unknown as unknown[][]).map((c) => String(c[2]));
      expect(texts.every((t) => t.includes('izniniz yok'))).toBe(true);
      expect(texts).toHaveLength(3);
    });

    it('izni olan işi yapar', async () => {
      const { bot, screensCalled } = buildBot([], {
        [WORKER]: {
          role: 'employee',
          shops: [{ id: SHOP_B, name: 'Şube', permissions: { ...readOnly, payments: { read: true, write: true } } }],
        },
      });
      await handle(bot, button(WORKER, 'pay:c1'));
      expect(screensCalled).toEqual(['paymentAmountPrompt']);
    });

    it('sistemin yetkili listesindeki kişi eskisi gibi bütün dükkânlara girer', async () => {
      const { bot, homeShops } = buildBot([String(ALLOWED)]);
      await handle(bot, message(ALLOWED, '/menu'));
      expect((homeShops[0] as unknown[]).length).toBe(2);
    });
  });

  describe('para yazan akışlar', () => {
    const WORKER = 222;
    const full = { customers: { read: true, write: true }, payments: { read: true, write: true } };

    it('oturumu düşmüş onay düğmesi hiçbir şey yazmaz, sebebini söyler', async () => {
      const { bot, screensCalled, sent } = buildBot([String(ALLOWED)], {}, new TelegramSessionService());
      for (const d of ['setfreeok', 'setfreeok:abc', 'payok', 'payok:abc', 'setfree', 'setfull', 'pm:card']) await handle(bot, button(ALLOWED, d));
      expect(screensCalled).toEqual([]);
      expect(sent).toHaveLength(7);
      expect(sent.every((x) => x.text.includes('süresi dolmuş'))).toBe(true);
    });

    it('onay düğmesi yalnız gösterildiği işlemi, bir kez onaylar', async () => {
      const sessions = new TelegramSessionService();
      const { bot, screensCalled } = buildBot([String(ALLOWED)], {}, sessions);
      sessions.actAs(ALLOWED);
      const old = sessions.newConfirm(-100);
      const current = sessions.newConfirm(-100);
      sessions.patch(-100, { data: { customerId: 'c1' } });
      await handle(bot, button(ALLOWED, `setfreeok:${old}`));
      expect(screensCalled).toEqual([]);
      await handle(bot, button(ALLOWED, `setfreeok:${current}`));
      await handle(bot, button(ALLOWED, `setfreeok:${current}`));
      expect(screensCalled).toEqual(['settleFree']);
    });

    it('yöntem değiştirilince önceki yöntemin çalışanı ve hesabı taşınmaz', async () => {
      const sessions = new TelegramSessionService();
      const { bot, screens } = buildBot([String(ALLOWED)], {}, sessions);
      (screens as Record<string, unknown>).paymentConfirm = async () => ({ text: 'onay', keyboard: [] });
      sessions.actAs(ALLOWED);
      sessions.patch(-100, { data: { customerId: 'c1', receivedById: 'u1', bankAccountId: 'b1' } });
      await handle(bot, button(ALLOWED, 'pm:card'));
      expect(sessions.get(-100).data).toMatchObject({ method: 'card', receivedById: '', bankAccountId: '' });
    });

    it('grupta iki kişinin yarım işlemleri karışmaz', () => {
      const sessions = new TelegramSessionService();
      sessions.actAs(1);
      sessions.patch(-100, { data: { customerId: 'ali' } });
      sessions.actAs(2);
      sessions.patch(-100, { data: { customerId: 'veli' } });
      sessions.actAs(1);
      expect(sessions.get(-100).data.customerId).toBe('ali');
    });

    it('vazgeçip müşteri kartına dönünce yarım işlem kalmaz', async () => {
      const sessions = new TelegramSessionService();
      const { bot, screensCalled } = buildBot([String(ALLOWED)], {}, sessions);
      sessions.actAs(ALLOWED);
      sessions.patch(-100, { awaiting: 'ledger-amount', data: { customerId: 'c1', closeDebt: '1' } });
      await handle(bot, button(ALLOWED, 'cst:c1'));
      await handle(bot, message(ALLOWED, '1500'));
      expect(screensCalled).toEqual(['customerCard', 'home']);
      expect(sessions.get(-100).data.closeDebt).toBeUndefined();
    });

    it('reddedilen işlemin nedeni kişiye yazılır; iç hata ayrıntısı yazılmaz', async () => {
      const { bot, screens, sent } = buildBot([String(ALLOWED)]);
      (screens as Record<string, unknown>).customerCard = async () => {
        throw new BadRequestException('Tutar <çok> yüksek.');
      };
      await handle(bot, button(ALLOWED, 'cst:c1'));
      expect(sent[0].text).toContain('Tutar &lt;çok&gt; yüksek.');
      (screens as Record<string, unknown>).customerCard = async () => {
        throw new Error('null value in column "customer_id"');
      };
      await handle(bot, button(ALLOWED, 'cst:c1'));
      expect(sent[1].text).toContain('İşlem yapılamadı');
      expect(sent[1].text).not.toContain('customer_id');
    });

    it('kiralaması dolmuş işletmede yalnız görüntüler', async () => {
      const { bot, screensCalled, api } = buildBot([], {
        [WORKER]: { role: 'employee', shops: [{ id: SHOP_B, name: 'Şube', permissions: full, expired: true }] },
      });
      await handle(bot, button(WORKER, 'cst:c1'));
      await handle(bot, button(WORKER, 'pay:c1'));
      expect(screensCalled).toEqual(['customerCard']);
      expect(String((api.editMessage.mock.calls as unknown as unknown[][]).at(-1)?.[2])).toContain('Kiralama süresi dolmuş');
    });

    it.each([
      ['1500', 1500], ['1.500,50', 1500.5], ['1500.5', 1500.5], ['1.500', 1500], ['1.500.000 TL', 1500000], ['₺1 500,00', 1500], ['1500 tl.', 1500],
      ['2 adet 1500', null], ['1.500 TL 50 kuruş', null], ['1,500', null], ['-50', null], ['0', null], ['10-20', null],
    ])('tutar "%s" → %s', async (text, amount) => {
      const sessions = new TelegramSessionService();
      const { bot, screensCalled, sent } = buildBot([String(ALLOWED)], {}, sessions);
      sessions.actAs(ALLOWED);
      sessions.patch(-100, { awaiting: 'ledger-amount', data: { customerId: 'c1' } });
      await handle(bot, message(ALLOWED, text));
      if (amount === null) {
        expect(screensCalled).toEqual([]);
        expect(sent[0].text).toContain('Tutarı anlayamadım');
      } else expect(screensCalled).toEqual([`ledgerSave:${amount}`]);
    });
  });
});
