import {
  canSendFreeText,
  decideChannel,
  encKey,
  fillTemplate,
  formatMoney,
  idempotencyKey,
  isDeliveredStage,
  jobCode,
  maskRecipient,
  MAX_ATTEMPTS,
  nextRetryDelayMs,
  sanitizeValue,
  signUnsubscribe,
  toE164,
  unknownVars,
  validateTemplate,
  validEmail,
  verifyUnsubscribe,
  unsubKey,
} from './customer-notice.util';
import { CustomerNoticeType, NOTICE_TYPE_INFO, NOTICE_TYPES } from './customer-notice.types';
import { open, seal } from '../../identity/secret-box';

describe('şablon doldurma', () => {
  it('bilinen değişkenleri doldurur', () => {
    expect(fillTemplate('Merhaba {musteri}, {is_no} hazır.', { musteri: 'Ayşe', is_no: 'TKF-1' })).toBe('Merhaba Ayşe, TKF-1 hazır.');
  });

  it('değerin içindeki {…} yeniden açılmaz (enjeksiyon yok)', () => {
    const out = fillTemplate('Sayın {musteri}', { musteri: '{isletme} {tutar}', isletme: 'GİZLİ', tutar: '999' });
    expect(out).toBe('Sayın {isletme} {tutar}');
    expect(out).not.toContain('GİZLİ');
  });

  it('bilinmeyen değişken boş kalır, eksik değer boş yazılır', () => {
    expect(fillTemplate('A {bilinmeyen} B {tutar}.', {})).toBe('A B.');
  });

  it('satır sonu, kontrol ve yön denetim karakterleri değerden atılır (başlık enjeksiyonu)', () => {
    expect(sanitizeValue('Ali\r\nBcc: x@y.z\t‮veli')).toBe('Ali Bcc: x@y.z veli');
    expect(fillTemplate('{musteri}', { musteri: 'a\nb' })).not.toMatch(/[\r\n]/);
  });

  it('değer 200 karakterle sınırlanır', () => {
    expect(sanitizeValue('x'.repeat(500))).toHaveLength(200);
  });

  it('şablon doğrulama: bilinmeyen değişken, uzunluk, kontrol karakteri reddedilir', () => {
    expect(unknownVars('{musteri} {foo} {bar}')).toEqual(['foo', 'bar']);
    expect(validateTemplate('Merhaba {musteri}')).toBeNull();
    expect(validateTemplate('')).toBeNull();
    expect(validateTemplate('{foo}')).toMatch(/Bilinmeyen/);
    expect(validateTemplate('x'.repeat(1001))).toMatch(/en çok/);
    expect(validateTemplate('a\u0000b')).toMatch(/geçersiz/);
  });

  it('her türün varsayılan şablonu yalnız tanımlı değişkenleri kullanır', () => {
    for (const t of NOTICE_TYPES) {
      expect(unknownVars(NOTICE_TYPE_INFO[t].body)).toEqual([]);
      expect(unknownVars(NOTICE_TYPE_INFO[t].subject)).toEqual([]);
    }
  });

  it('ödeme makbuzu metni "mali değeri yoktur" notunu taşır', () => {
    expect(NOTICE_TYPE_INFO[CustomerNoticeType.PAYMENT_RECEIVED].body).toMatch(/Mali değeri yoktur/);
  });
});

describe('telefon E.164 ve e-posta', () => {
  it.each([
    ['0532 123 45 67', '+905321234567'],
    ['532 123 45 67', '+905321234567'],
    ['+90 532 123 45 67', '+905321234567'],
    ['905321234567', '+905321234567'],
    ['0090 532 123 45 67', '+905321234567'],
    ['+44 20 7946 0958', '+442079460958'],
  ])('%s → %s', (raw, out) => {
    expect(toE164(raw)).toBe(out);
  });

  it.each([['0212 123 45 67'], ['123'], [''], [null], [undefined], ['abc'], ['1234567']])('geçersiz/sabit hat: %s', (raw) => {
    expect(toE164(raw as string)).toBeNull();
  });

  it('e-posta sıkı doğrulanır ve küçük harfe çevrilir', () => {
    expect(validEmail(' Ayse@Ornek.com ')).toBe('ayse@ornek.com');
    expect(validEmail('a b@c.com')).toBeNull();
    expect(validEmail('a@b')).toBeNull();
    expect(validEmail('a@b.com\r\nBcc: x@y.z')).toBeNull();
    expect(validEmail(null)).toBeNull();
  });

  it('alıcı günlükte maskelenir', () => {
    expect(maskRecipient('email', 'ayse@ornek.com')).toBe('a***@ornek.com');
    const m = maskRecipient('whatsapp', '+905321234567');
    expect(m).not.toContain('5321234');
    expect(m.endsWith('67')).toBe(true);
  });
});

describe('matris çözümleme (tür + kanal + vazgeçme)', () => {
  const ok = { enabled: true, channelReady: true, optedOut: false, contact: 'a@b.com', contactPresent: true, limitReached: false };

  it('kapalı matris: gönderme ve günlük yazma', () => {
    expect(decideChannel({ ...ok, enabled: false })).toEqual({ send: false, log: false });
  });

  it('açık ve hazır: gönderir', () => {
    expect(decideChannel(ok)).toEqual({ send: true });
  });

  it('vazgeçen müşteriye gönderilmez, nedeniyle atlandı yazılır', () => {
    expect(decideChannel({ ...ok, optedOut: true })).toEqual({ send: false, log: true, reason: 'opted_out' });
  });

  it('iletişim bilgisi yok / geçersiz / kanal hazır değil / sınır dolu nedenleri', () => {
    expect(decideChannel({ ...ok, contactPresent: false, contact: null })).toMatchObject({ reason: 'no_contact' });
    expect(decideChannel({ ...ok, contact: null })).toMatchObject({ reason: 'invalid_contact' });
    expect(decideChannel({ ...ok, channelReady: false })).toMatchObject({ reason: 'not_configured' });
    expect(decideChannel({ ...ok, limitReached: true })).toMatchObject({ reason: 'daily_limit' });
  });

  it('WhatsApp: şablon yok ve pencere kapalıysa atlanır', () => {
    expect(decideChannel({ ...ok, whatsappSendable: false })).toMatchObject({ send: false, reason: 'no_template' });
    expect(decideChannel({ ...ok, whatsappSendable: true })).toEqual({ send: true });
  });

  it('vazgeçme diğer nedenlerden önce gelir', () => {
    expect(decideChannel({ ...ok, optedOut: true, channelReady: false, limitReached: true })).toMatchObject({ reason: 'opted_out' });
  });

  it('24 saatlik serbest mesaj penceresi', () => {
    const now = new Date('2026-12-07T12:00:00Z');
    expect(canSendFreeText(null, now)).toBe(false);
    expect(canSendFreeText(new Date('2026-12-07T13:00:00Z'), now)).toBe(true);
    expect(canSendFreeText(new Date('2026-12-07T11:59:00Z'), now)).toBe(false);
  });
});

describe('idempotent anahtar ve yeniden deneme', () => {
  it('aynı olay aynı anahtarı, farklı kanal/müşteri/olay farklı anahtarı üretir', () => {
    const a = idempotencyKey(CustomerNoticeType.JOB_STAGE, 'email', 'c1', 'stage:j1:h1');
    expect(idempotencyKey(CustomerNoticeType.JOB_STAGE, 'email', 'c1', 'stage:j1:h1')).toBe(a);
    expect(idempotencyKey(CustomerNoticeType.JOB_STAGE, 'whatsapp', 'c1', 'stage:j1:h1')).not.toBe(a);
    expect(idempotencyKey(CustomerNoticeType.JOB_STAGE, 'email', 'c2', 'stage:j1:h1')).not.toBe(a);
    expect(idempotencyKey(CustomerNoticeType.JOB_STAGE, 'email', 'c1', 'stage:j1:h2')).not.toBe(a);
  });

  it('anahtar 200 karakteri aşmaz', () => {
    expect(idempotencyKey(CustomerNoticeType.JOB_STAGE, 'email', 'c1', 'x'.repeat(500))).toHaveLength(200);
  });

  it('üstel geri çekilme: 1 dk, 4 dk, sonra pes (en çok 3 deneme)', () => {
    expect(MAX_ATTEMPTS).toBe(3);
    expect(nextRetryDelayMs(1)).toBe(60_000);
    expect(nextRetryDelayMs(2)).toBe(240_000);
    expect(nextRetryDelayMs(3)).toBeNull();
    expect(nextRetryDelayMs(7)).toBeNull();
  });
});

describe('vazgeçme jetonu', () => {
  const key = unsubKey('gizli');
  const S = '11111111-1111-4111-8111-111111111111';
  const C = '22222222-2222-4222-8222-222222222222';

  it('imzalı jeton doğrulanır ve kimlikleri geri verir', () => {
    const t = signUnsubscribe(key, S, C, 'email');
    expect(verifyUnsubscribe(key, t)).toEqual({ shopId: S, customerId: C, target: 'email' });
  });

  it('değiştirilmiş yük ya da farklı anahtar reddedilir', () => {
    const t = signUnsubscribe(key, S, C, 'email');
    const [p, sig] = t.split('.');
    const forged = `${Buffer.from(`${S}|33333333-3333-4333-8333-333333333333|email`).toString('base64url')}.${sig}`;
    expect(verifyUnsubscribe(key, forged)).toBeNull();
    expect(verifyUnsubscribe(unsubKey('baska'), t)).toBeNull();
    expect(verifyUnsubscribe(key, `${p}.`)).toBeNull();
    expect(verifyUnsubscribe(key, 'çöp')).toBeNull();
    expect(verifyUnsubscribe(key, 'x'.repeat(400))).toBeNull();
  });

  it('bilinmeyen hedef kanal reddedilir', () => {
    const payload = Buffer.from(`${S}|${C}|sms`).toString('base64url');
    const t = signUnsubscribe(key, S, C, 'all');
    expect(verifyUnsubscribe(key, t)?.target).toBe('all');
    expect(verifyUnsubscribe(key, `${payload}.${t.split('.')[1]}`)).toBeNull();
  });
});

describe('gizli değer şifreleme (WhatsApp jetonu)', () => {
  it('seal/open gidiş-dönüş yapar; açık metin şifreli çıktıda yoktur; yanlış anahtar çözemez', () => {
    const k = encKey('s');
    const boxed = seal('EAAGm0PX4ZCpsBA-gizli-jeton', k);
    expect(boxed).not.toContain('gizli-jeton');
    expect(open(boxed, k)).toBe('EAAGm0PX4ZCpsBA-gizli-jeton');
    expect(open(boxed, encKey('baska'))).toBeNull();
  });
});

describe('biçimler', () => {
  it('para ve iş kodu', () => {
    expect(formatMoney(1234.5)).toMatch(/^1\.234,50\s?₺$/);
    expect(formatMoney(10, 'USD')).toBe('10,00 USD');
    expect(formatMoney(undefined)).toBe('');
    expect(jobCode('a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d')).toBe('#A1B2C3D4');
  });

  it('"Teslim" aşaması Türkçe büyük/küçük harf duyarsız tanınır', () => {
    expect(isDeliveredStage('Teslim')).toBe(true);
    expect(isDeliveredStage('TESLİM edildi')).toBe(true);
    expect(isDeliveredStage('Montaj')).toBe(false);
  });
});
