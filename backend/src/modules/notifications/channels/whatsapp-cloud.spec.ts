import { buildWhatsappBody, sendWhatsapp } from './whatsapp-cloud';

const creds = { token: 'TOKEN-GIZLI', phoneNumberId: '123456789', apiVersion: 'v21.0' };

describe('WhatsApp Cloud API istemcisi', () => {
  it('şablon gövdesi: ad, dil ve sıralı gövde parametreleri; numara yalnız rakam', () => {
    const b = buildWhatsappBody('+90 532 123 45 67', { kind: 'template', name: 'is_hazir', lang: 'tr', params: ['Ayşe', 'TKF-1'] });
    expect(b).toMatchObject({
      messaging_product: 'whatsapp',
      to: '905321234567',
      type: 'template',
      template: { name: 'is_hazir', language: { code: 'tr' }, components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ayşe' }, { type: 'text', text: 'TKF-1' }] }] },
    });
  });

  it('serbest metin gövdesi', () => {
    expect(buildWhatsappBody('+905321234567', { kind: 'text', text: 'Merhaba' })).toMatchObject({ type: 'text', text: { body: 'Merhaba' } });
  });

  it('boş parametre "-" olur (Meta boş parametreyi reddeder)', () => {
    const b = buildWhatsappBody('905321234567', { kind: 'template', name: 'x', lang: 'tr', params: [''] }) as { template: { components: { parameters: { text: string }[] }[] } };
    expect(b.template.components[0].parameters[0].text).toBe('-');
  });

  it('başarılı gönderimde Bearer jetonuyla doğru adrese gider; iletiyi kimliğiyle döner', async () => {
    const fetchFn = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: 'wamid.1' }] }) });
    const r = await sendWhatsapp(creds, '+905321234567', { kind: 'text', text: 'a' }, fetchFn as unknown as typeof fetch);
    expect(r).toEqual({ success: true, messageId: 'wamid.1' });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v21.0/123456789/messages');
    expect(init.headers.Authorization).toBe('Bearer TOKEN-GIZLI');
  });

  it('hata yanıtında jeton hata metnine sızmaz', async () => {
    const fetchFn = jest.fn().mockResolvedValue({ ok: false, status: 401, text: async () => 'Invalid OAuth' });
    const r = await sendWhatsapp(creds, '+905321234567', { kind: 'text', text: 'a' }, fetchFn as unknown as typeof fetch);
    expect(r.success).toBe(false);
    expect(r.error).toContain('401');
    expect(r.error).not.toContain('TOKEN-GIZLI');
  });

  it('ağ hatası yutulur ve başarısız döner', async () => {
    const fetchFn = jest.fn().mockRejectedValue(new Error('ECONNRESET'));
    expect(await sendWhatsapp(creds, '+905321234567', { kind: 'text', text: 'a' }, fetchFn as unknown as typeof fetch)).toEqual({ success: false, error: 'ECONNRESET' });
  });

  it('geçersiz numara kimliği / şablon adı hiç istek göndermez', async () => {
    const fetchFn = jest.fn();
    expect((await sendWhatsapp({ ...creds, phoneNumberId: '../x' }, '+9053', { kind: 'text', text: 'a' }, fetchFn as unknown as typeof fetch)).success).toBe(false);
    expect((await sendWhatsapp(creds, '+9053', { kind: 'template', name: 'Büyük Ad', lang: 'tr', params: [] }, fetchFn as unknown as typeof fetch)).success).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
