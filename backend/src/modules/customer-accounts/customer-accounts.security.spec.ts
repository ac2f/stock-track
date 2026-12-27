import 'reflect-metadata';
import { METHOD_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { RATE_LIMIT_KEY } from '../../common/cache/rate-limit';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { SHOP_ACCESS_KEY, SHOP_FEATURE_KEY, NO_SHOP_KEY } from '../../common/shop/shop-access.decorator';
import { CustomerAccountsAdminController } from './controllers/customer-accounts-admin.controller';
import { CustomerPanelController } from './controllers/customer-panel.controller';
import { CustomerRegistrationController } from './controllers/customer-registration.controller';
import { ShopCustomerRequestsController } from './controllers/shop-customer-requests.controller';
import { linkedRecordSql, quoteBelongsSql, requestQuoteSql, shopOpenSql, visibleQuoteSql } from './services/customer-access.sql';
import { hashInviteCode } from './services/customer-panel.service';
import { newInviteCode } from './services/shop-customer-requests.service';

type Ctl = { prototype: Record<string, unknown> };
const handlers = (c: Ctl) =>
  Object.getOwnPropertyNames(c.prototype)
    .filter((k) => k !== 'constructor' && typeof c.prototype[k] === 'function' && Reflect.hasMetadata(METHOD_METADATA, c.prototype[k] as object))
    .map((k) => ({ key: k, fn: c.prototype[k] as object, method: Reflect.getMetadata(METHOD_METADATA, c.prototype[k] as object) as number }));

describe('müşteri hesabı güvenliği', () => {
  it('kayıt ucu herkese açıktır ama IP ve e-posta başına hız sınırlıdır', () => {
    const h = handlers(CustomerRegistrationController as unknown as Ctl)[0];
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, h.fn)).toBe(true);
    const rules = Reflect.getMetadata(RATE_LIMIT_KEY, h.fn) as { by: string }[];
    expect(rules.map((r) => r.by).sort()).toEqual(['ip', 'none']);
  });

  it('müşteri panelinde talep açma, ek yükleme, kod deneme ve bağ isteği hız sınırlıdır', () => {
    const limited = handlers(CustomerPanelController as unknown as Ctl)
      .filter((h) => Reflect.getMetadata(RATE_LIMIT_KEY, h.fn))
      .map((h) => h.key);
    for (const k of ['createRequest', 'addAttachment', 'redeem', 'requestLink', 'changePassword']) expect(limited).toContain(k);
  });

  it('davet kodu denemesi hesap ve IP başına sıkı sınırlıdır', () => {
    const h = handlers(CustomerPanelController as unknown as Ctl).find((x) => x.key === 'redeem')!;
    const rules = Reflect.getMetadata(RATE_LIMIT_KEY, h.fn) as { by: string; limit: number }[];
    expect(rules.some((r) => r.by === 'user' && r.limit <= 10)).toBe(true);
    expect(rules.some((r) => r.by === 'ip')).toBe(true);
  });

  it('işletme tarafı uçlarının hepsi yetki ister ve özellik anahtarına bağlıdır', () => {
    expect(Reflect.getMetadata(SHOP_FEATURE_KEY, ShopCustomerRequestsController)).toBe('customerRequests');
    for (const h of handlers(ShopCustomerRequestsController as unknown as Ctl)) {
      expect(Reflect.getMetadata(SHOP_ACCESS_KEY, h.fn)).toBeDefined();
      // değiştiren uçlar yazma yetkisi ister
      if (h.method === RequestMethod.POST) expect(Reflect.getMetadata(SHOP_ACCESS_KEY, h.fn).level).toBe('write');
    }
  });

  it('platform müşteri hesapları ucu dükkânsızdır ve yalnız sistem sahibine açıktır', () => {
    expect(Reflect.getMetadata(NO_SHOP_KEY, CustomerAccountsAdminController)).toBe(true);
    expect(Reflect.getMetadata('roles', CustomerAccountsAdminController)).toEqual(['owner']);
  });

  it('müşteri sorguları işletmeyi ve hesabı açıkça bağlar (başka müşteri/işletme verisi sızmaz)', () => {
    expect(shopOpenSql('s')).toContain("s.status = 'active'");
    expect(shopOpenSql('s')).toContain('customerRequests');
    expect(quoteBelongsSql('$1')).toContain('r.account_id = $1');
    expect(quoteBelongsSql('$1')).toContain("l.status = 'active'");
    const v = visibleQuoteSql('$1');
    expect(v).not.toContain("'draft'");
    expect(v).toContain("'sent'");
    expect(linkedRecordSql('$1', 'x.customer_id', 'x.shop_id')).toContain("l.status = 'active'");
    expect(linkedRecordSql('$1', 'x.customer_id', 'x.shop_id')).toContain('l.shop_id = x.shop_id');
  });

  it('teklif başka müşteriye çevrildiyse işi ve satışı talep sahibine görünmez', () => {
    expect(requestQuoteSql('$1', 'j.quote_id', 'j.shop_id')).toMatch(/r\.customer_id IS NOT DISTINCT FROM rq\.buyer_customer_id/);
  });

  it('davet kodu karışmayan harflerden, 8 hane; özeti büyük/küçük harften bağımsız', () => {
    for (let i = 0; i < 50; i++) expect(newInviteCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(hashInviteCode(' abcd2345 ')).toBe(hashInviteCode('ABCD2345'));
    expect(hashInviteCode('ABCD2345')).toMatch(/^[0-9a-f]{64}$/);
  });
});
