import { ForbiddenException } from '@nestjs/common';
import type { ShopAccessInfo } from '../../shops/shop-access.service';
import { CustomerNoticeController } from './customer-notice.controller';
import { CustomerNoticeService } from './customer-notice.service';
import { unsubscribePage } from './unsubscribe-page';
import { addDays, CustomerNoticeScheduler, weekBucket } from './customer-notice.scheduler';
import { ShopContext } from '../../../common/shop/shop-context';
import { encKey } from './customer-notice.util';
import { seal } from '../../identity/secret-box';

const shop = (over: Partial<ShopAccessInfo>) =>
  ({ isAdmin: false, isOwner: false, permissions: { quotes: { read: true, write: true }, processing: { read: true, write: true }, settings: { read: true, write: true } }, ...over }) as unknown as ShopAccessInfo;

describe('müşteri bildirimi yetkileri', () => {
  const svc = {
    matrix: jest.fn().mockResolvedValue({}),
    saveMatrix: jest.fn().mockResolvedValue(undefined),
    log: jest.fn().mockResolvedValue([]),
    channelStatus: jest.fn().mockResolvedValue({}),
    saveWhatsappConfig: jest.fn(),
    removeWhatsappConfig: jest.fn(),
    sendTest: jest.fn(),
    waLink: jest.fn().mockResolvedValue({}),
  };
  const ctl = new CustomerNoticeController(svc as unknown as CustomerNoticeService);
  const worker = shop({}); // "ayarlar" izni olsa bile yönetici değil
  const admin = shop({ isAdmin: true });

  beforeEach(() => jest.clearAllMocks());

  it('çalışan matrisi okuyamaz/yazamaz, günlüğü göremez, WhatsApp kimliğini okuyamaz/yazamaz/silemez, örnek gönderemez (403)', async () => {
    const forbidden = (fn: () => unknown) => expect(fn).toThrow(ForbiddenException);
    forbidden(() => ctl.matrix(worker));
    await expect(ctl.saveMatrix(worker, { items: [] })).rejects.toBeInstanceOf(ForbiddenException);
    forbidden(() => ctl.log(worker));
    ShopContext.run({ shopId: '11111111-1111-4111-8111-111111111111' }, () => forbidden(() => ctl.whatsapp(worker)));
    await expect(ctl.saveWhatsapp(worker, { phoneNumberId: '1', token: 'x' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(ctl.removeWhatsapp(worker)).rejects.toBeInstanceOf(ForbiddenException);
    forbidden(() => ctl.test(worker, { id: 'u' } as never, { type: 'job_ready', channel: 'email' }));
    expect(svc.saveMatrix).not.toHaveBeenCalled();
    expect(svc.saveWhatsappConfig).not.toHaveBeenCalled();
    expect(svc.removeWhatsappConfig).not.toHaveBeenCalled();
    expect(svc.sendTest).not.toHaveBeenCalled();
  });

  it('işletme yöneticisi ve sistem sahibi yönetir', async () => {
    await ctl.matrix(admin);
    await ctl.saveMatrix(admin, { items: [] });
    await ctl.matrix(shop({ isOwner: true }));
    expect(svc.matrix).toHaveBeenCalledTimes(3); // 2 okuma + kayıttan sonraki yeniden okuma
    expect(svc.saveMatrix).toHaveBeenCalledTimes(1);
  });

  it('wa.me bağlantısı: ilgili alanın okuma izni olan çalışana açık, izni olmayana kapalı', () => {
    expect(() => ctl.waLink(worker, 'quote', 'q1')).not.toThrow();
    const noQuotes = shop({ permissions: { quotes: { read: false, write: false }, processing: { read: true, write: false } } as never });
    expect(() => ctl.waLink(noQuotes, 'quote', 'q1')).toThrow(ForbiddenException);
    expect(() => ctl.waLink(noQuotes, 'job', 'j1')).not.toThrow();
  });
});

describe('WhatsApp kimliği yanıtta jeton içermez', () => {
  it('channelStatus yalnız "tanımlı" bilgisi ve son 4 hane ipucu döndürür', async () => {
    const token = 'EAAGm0PX4ZCpsBAJETON-GIZLI-1234567890';
    const enc = seal(token, encKey('stocktrack'));
    const ds = {
      query: jest.fn(async (sql: string) =>
        sql.includes('token_enc')
          ? [{ phone_number_id: '109876543210', token_enc: enc }]
          : [{ phone_number_id: '109876543210', token_hint: '7890' }],
      ),
    };
    const config = { get: () => undefined };
    const whatsapp = { systemCreds: () => null, version: 'v21.0' };
    const mail = { configured: false, provider: 'log' };
    const svc = new CustomerNoticeService(ds as never, mail as never, whatsapp as never, {} as never, {} as never, {} as never, config as never);
    const out = await svc.channelStatus('11111111-1111-4111-8111-111111111111');
    const json = JSON.stringify(out);
    expect(json).not.toContain(token);
    expect(json).not.toContain(enc);
    expect(out.whatsapp.own).toEqual({ phoneNumberId: '109876543210', tokenSet: true, tokenHint: '7890' });
    expect(out.whatsapp.ready).toBe(true);
    expect(out.whatsapp.source).toBe('shop');
  });
});

describe('vazgeçme sayfası ve zamanlayıcı yardımcıları', () => {
  it('işletme adı HTML kaçışlıdır', () => {
    const html = unsubscribePage({ kind: 'done', shopName: '<script>alert(1)</script>"&', target: 'email', token: 't' });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('geçersiz bağlantı sayfası işletme adı içermez', () => {
    expect(unsubscribePage({ kind: 'invalid' })).toContain('geçersiz');
  });

  it('haftalık anahtar aynı haftada sabit, sonraki haftada değişir; gün ekleme', () => {
    expect(weekBucket('2026-12-07')).toBe(weekBucket('2026-12-08'));
    expect(weekBucket('2026-12-07') + 1).toBe(weekBucket('2026-12-14'));
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
});

describe('müşteriye giden sözler ve randevu hatırlatması', () => {
  const SHOP = '11111111-1111-4111-8111-111111111111';

  it('{durum} alanı teklifin iç adını değil Türkçesini taşır', async () => {
    for (const [status, durum] of [['sent', 'Gönderildi'], ['accepted', 'Kabul edildi'], ['converted', 'Kabul edildi'], ['draft', 'Taslak']]) {
      const ds = { query: async () => [{ buyer_customer_id: 'c', quote_no: 'TKF-1', status, base_total: '10', total: '10', currency: 'TRY' }] };
      const svc = new CustomerNoticeService(ds as never, {} as never, {} as never, {} as never, {} as never, {} as never, { get: () => undefined } as never);
      expect((await svc.quoteContext(SHOP, 'q'))?.values.durum).toBe(durum);
    }
  });

  it('silinen ya da iptal edilen işin randevusu hatırlatılacaklar arasından elenir', async () => {
    let sql = '';
    const ds = { query: async (q: string) => ((sql = q), []) };
    const sch = new CustomerNoticeScheduler({} as never, {} as never, ds as never, { get: () => true } as never);
    await ShopContext.forShop(SHOP, () => sch.remindAppointments());
    expect(sql).toMatch(/NOT EXISTS \(SELECT 1 FROM processing_jobs/);
    expect(sql).toMatch(/j\.deleted_at IS NOT NULL OR j\.status = 'cancelled'/);
  });
});
