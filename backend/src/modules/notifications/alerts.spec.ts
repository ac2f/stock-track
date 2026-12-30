import { ShopContext } from '../../common/shop/shop-context';
import { fullPermissions } from '../../common/shop/shop-permissions';
import { AlertsService } from './alerts.service';
import { resolveAlerts } from './enums/alert-events';
import { NotificationChannel } from './enums/notification.enums';
import { canSeeAlerts, isPushEndpoint, PushService } from './push/push.service';

const send = jest.fn();
jest.mock('web-push', () => ({ generateVAPIDKeys: () => ({ publicKey: 'P', privateKey: 'gizli-anahtar' }), sendNotification: (...a: unknown[]) => send(...a) }));

const SHOP = '11111111-1111-4111-8111-111111111111';

describe('olay bildirimleri', () => {
  it('kayıtsız seçimler varsayılana düşer, bozuk değer sayılmaz', () => {
    const p = resolveAlerts({ quote_viewed: { app: false }, quote_note: { telegram: 'x' }, baska: { app: true } });
    expect(p.quote_viewed).toEqual({ app: false, telegram: false });
    expect(p.quote_note).toEqual({ app: true, telegram: true });
    expect(p).not.toHaveProperty('baska');
  });

  const build = (prefs: object) => {
    const notify = jest.fn(async () => undefined);
    const push = jest.fn(async () => 1);
    const svc = new AlertsService({} as never, {} as never, { notify } as never, { getAlerts: async () => resolveAlerts(prefs) } as never, { send: push } as never);
    const raise = () => ShopContext.forShop(SHOP, () => svc.raise({ event: 'quote_viewed', subject: 's', body: 'b', link: '/quotes' }));
    return { notify, push, raise };
  };

  it('yalnız uygulama açıkken Telegram’a gitmez, telefona gider', async () => {
    const t = build({});
    await t.raise();
    expect(t.notify).toHaveBeenCalledWith(expect.objectContaining({ channels: [NotificationChannel.LOG], event: 'quote_viewed' }));
    expect(t.push).toHaveBeenCalledWith(SHOP, expect.objectContaining({ link: '/quotes' }));
  });

  it('yalnız Telegram açıkken 🔔 kutusuna ve telefona düşmez; ikisi de kapalıysa hiçbir şey olmaz', async () => {
    const t = build({ quote_viewed: { app: false, telegram: true } });
    await t.raise();
    expect(t.notify).toHaveBeenCalledWith(expect.objectContaining({ event: undefined }));
    expect(t.push).not.toHaveBeenCalled();
    const off = build({ quote_viewed: { app: false } });
    await off.raise();
    expect(off.notify).not.toHaveBeenCalled();
  });

  it('yalnız tarayıcı üreticilerinin bildirim sunucusu kabul edilir', () => {
    expect(isPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.kotu.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com:8443/x', 'x']) {
      expect(isPushEndpoint(bad)).toBe(false);
    }
  });

  it('teklifleri göremeyen çalışan bildirim görmez', () => {
    expect(canSeeAlerts({ isOwner: false, isAdmin: false, permissions: { ...fullPermissions(), quotes: { read: false, write: false } } })).toBe(false);
    expect(canSeeAlerts({ isOwner: false, isAdmin: true, permissions: {} as never })).toBe(true);
  });

  it('erişimi kalkmış kişiye gönderilmez; silinmiş cihazın kaydı temizlenir', async () => {
    const row = (id: string, user_id: string) => ({ id, user_id, role: 'employee', endpoint: 'https://fcm.googleapis.com/' + id, p256dh: 'p', auth: 'a', origin: '' });
    const del = jest.fn(async () => undefined);
    let priv = '';
    const query = jest.fn(async (sql: string, args: unknown[]) => {
      if (sql.startsWith('UPDATE system_settings')) return void (priv = String(args[1]));
      if (sql.includes('FROM system_settings')) return [{ id: 'x', pub: 'P', priv }];
      return [row('1', 'u1'), row('2', 'gitti'), row('3', 'u1')];
    });
    const access = { resolve: async (u: { id: string }) => { if (u.id === 'gitti') throw new Error('yok'); return { isOwner: false, isAdmin: true }; } };
    send.mockResolvedValueOnce({}).mockRejectedValueOnce({ statusCode: 410 });
    const svc = new PushService({ delete: del } as never, { query } as never, access as never, { get: () => 'gizli' } as never);
    expect(await svc.send(SHOP, { title: 't', body: 'b' })).toBe(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(del).toHaveBeenCalledWith({ id: '3' });
    expect(priv).toMatch(/^v1\./);
    expect(priv).not.toContain('gizli-anahtar');
  });
});
