import { WhatsappChannel } from './whatsapp.channel';

describe('WhatsApp kanalı alıcı numarası', () => {
  const real = global.fetch;
  afterEach(() => {
    global.fetch = real;
  });
  it.each([
    ['0532 123 45 67', '905321234567'],
    ['5321234567', '905321234567'],
    ['+90 532 123 45 67', '905321234567'],
    ['+49 30 123456', '4930123456'],
  ])('%s ülke koduyla gider', async (phone, to) => {
    const sent = jest.fn().mockResolvedValue({ ok: true });
    global.fetch = sent as never;
    const ch = new WhatsappChannel({ get: (k: string) => (k.endsWith('Version') ? 'v21.0' : '12345') } as never);
    await expect(ch.send({ whatsappPhone: phone, body: 'x' } as never)).resolves.toEqual({ success: true });
    expect(JSON.parse(sent.mock.calls[0][1].body).to).toBe(to);
  });
});
