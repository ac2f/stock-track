import { buildMessage } from './smtp-client';

describe('e-posta başlıkları (gönderen adı, yanıt adresi, vazgeçme)', () => {
  const base = { to: 'a@b.com', subject: 'Konu', text: 'Gövde' };

  it('gönderen adı işletme adıdır, adres SMTP_FROM kalır; Türkçe ad kodlanır', () => {
    const raw = buildMessage('no-reply@sunucu.com', { ...base, fromName: 'Işık Tabela' });
    const from = /^From: (.*)$/m.exec(raw)![1];
    expect(from).toMatch(/^=\?UTF-8\?B\?.+\?= <no-reply@sunucu\.com>$/);
    expect(buildMessage('no-reply@sunucu.com', { ...base, fromName: 'Ay Tabela' })).toContain('From: "Ay Tabela" <no-reply@sunucu.com>');
  });

  it('Reply-To ve List-Unsubscribe başlıkları eklenir', () => {
    const raw = buildMessage('x@y.com', {
      ...base,
      replyTo: 'isletme@ornek.com',
      headers: { 'List-Unsubscribe': '<https://ornek.com/u?t=1>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    });
    expect(raw).toContain('Reply-To: isletme@ornek.com');
    expect(raw).toContain('List-Unsubscribe: <https://ornek.com/u?t=1>');
    expect(raw).toContain('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
  });

  it('satır sonu içeren ad/yanıt/başlık reddedilir (başlık enjeksiyonu)', () => {
    expect(() => buildMessage('x@y.com', { ...base, fromName: 'A\r\nBcc: z@z.com' })).toThrow();
    expect(() => buildMessage('x@y.com', { ...base, replyTo: 'a@b.com\r\nBcc: z@z.com' })).toThrow();
    expect(() => buildMessage('x@y.com', { ...base, headers: { 'X-A': 'b\nc: d' } })).toThrow();
    expect(() => buildMessage('x@y.com', { ...base, headers: { 'X A': 'b' } })).toThrow();
  });

  it('gönderen adındaki tırnak ve açılı ayraç atılır', () => {
    const raw = buildMessage('x@y.com', { ...base, fromName: 'Ali" <evil@x.com>' });
    expect(raw).toContain('From: "Ali evil@x.com" <x@y.com>');
  });
});
