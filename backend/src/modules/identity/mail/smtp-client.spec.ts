import * as net from 'net';
import { buildMessage, SmtpMailer } from './smtp-client';
import { MailService, smtpSettingsFromEnv } from './mail.service';
import { LogMailer } from './log-mailer';
import { SmtpSettings } from './mail.types';

interface Fake {
  port: number;
  log: string[];
  data: string;
  close: () => Promise<void>;
}

/** Düz (TLS'siz) sahte SMTP sunucusu; EHLO yanıtı ve AUTH kabulü ayarlanabilir. */
async function fakeServer(caps: string[] = ['250-localhost', '250-AUTH PLAIN LOGIN', '250 SIZE 1000000'], rejectAuth = false): Promise<Fake> {
  const log: string[] = [];
  const state = { data: '' };
  const server = net.createServer((sock) => {
    sock.setEncoding('utf8');
    let inData = false;
    let buf = '';
    let auth = 0;
    sock.write('220 fake ESMTP\r\n');
    sock.on('data', (d: string) => {
      buf += d;
      let i: number;
      while (inData ? buf.includes('\r\n.\r\n') : (i = buf.indexOf('\r\n')) >= 0) {
        if (inData) {
          const end = buf.indexOf('\r\n.\r\n');
          state.data = buf.slice(0, end);
          buf = buf.slice(end + 5);
          inData = false;
          sock.write('250 kuyruga alindi\r\n');
          continue;
        }
        const line = buf.slice(0, i!);
        buf = buf.slice(i! + 2);
        log.push(line);
        if (auth === 1) { auth = 2; sock.write('334 UGFzc3dvcmQ6\r\n'); continue; }
        if (auth === 2) { auth = 0; sock.write(rejectAuth ? '535 hatali\r\n' : '235 ok\r\n'); continue; }
        if (/^EHLO/i.test(line)) sock.write(caps.join('\r\n') + '\r\n');
        else if (/^AUTH PLAIN/i.test(line)) sock.write(rejectAuth ? '535 hatali\r\n' : '235 ok\r\n');
        else if (/^AUTH LOGIN/i.test(line)) { auth = 1; sock.write('334 VXNlcm5hbWU6\r\n'); }
        else if (/^MAIL FROM/i.test(line) || /^RCPT TO/i.test(line)) sock.write('250 ok\r\n');
        else if (/^DATA/i.test(line)) { inData = true; sock.write('354 devam\r\n'); }
        else if (/^QUIT/i.test(line)) sock.end('221 bye\r\n');
        else sock.write('500 ?\r\n');
      }
    });
    sock.on('error', () => undefined);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    port: (server.address() as net.AddressInfo).port,
    log,
    get data() { return state.data; },
    close: () => new Promise<void>((r) => server.close(() => r())),
  } as Fake;
}

const settings = (port: number, over: Partial<SmtpSettings> = {}): SmtpSettings => ({
  host: '127.0.0.1', port, secure: false, requireStarttls: false, user: '', password: '',
  from: 'StockTrack <no-reply@firma.com>', rejectUnauthorized: true, timeoutMs: 3000, ...over,
});
const msg = { to: 'ali@firma.com', subject: 'Şifre sıfırlama', text: 'Merhaba Ali,\n.nokta ile başlayan satır\nBağlantı: https://x/y?token=abc' };

describe('SMTP istemcisi', () => {
  it('ileti gönderir: MAIL FROM/RCPT TO/DATA; UTF-8 konu ve gövde doğru kodlanır', async () => {
    const srv = await fakeServer();
    try {
      await new SmtpMailer(settings(srv.port)).send(msg);
      expect(srv.log).toEqual(expect.arrayContaining(['MAIL FROM:<no-reply@firma.com>', 'RCPT TO:<ali@firma.com>', 'DATA']));
      expect(srv.data).toContain('Subject: =?UTF-8?B?' + Buffer.from(msg.subject).toString('base64') + '?=');
      const body = srv.data.split('\r\n\r\n')[1].replace(/\r\n/g, '');
      expect(Buffer.from(body, 'base64').toString('utf8')).toBe(msg.text);
    } finally {
      await srv.close();
    }
  });

  it('AUTH PLAIN: kimlik bilgisi doğru kodlanır', async () => {
    const srv = await fakeServer();
    try {
      await new SmtpMailer(settings(srv.port, { user: 'kullanici', password: 'p@rola' })).send(msg);
      const line = srv.log.find((l) => l.startsWith('AUTH PLAIN'))!;
      expect(Buffer.from(line.slice(11), 'base64').toString()).toBe('\0kullanici\0p@rola');
    } finally {
      await srv.close();
    }
  });

  it('PLAIN yoksa AUTH LOGIN', async () => {
    const srv = await fakeServer(['250-localhost', '250 AUTH LOGIN']);
    try {
      await new SmtpMailer(settings(srv.port, { user: 'u', password: 'p' })).send(msg);
      expect(srv.log).toEqual(expect.arrayContaining(['AUTH LOGIN', Buffer.from('u').toString('base64'), Buffer.from('p').toString('base64')]));
    } finally {
      await srv.close();
    }
  });

  it('kimlik reddedilirse fırlatır', async () => {
    const srv = await fakeServer(undefined, true);
    try {
      await expect(new SmtpMailer(settings(srv.port, { user: 'u', password: 'x' })).send(msg)).rejects.toThrow(/AUTH reddedildi \(535\)/);
    } finally {
      await srv.close();
    }
  });

  it('STARTTLS zorunlu ama sunucu sunmuyorsa kimlik bilgisi/ileti DÜZ gönderilmez', async () => {
    const srv = await fakeServer();
    try {
      await expect(new SmtpMailer(settings(srv.port, { requireStarttls: true, user: 'u', password: 'p' })).send(msg)).rejects.toThrow(/STARTTLS/);
      expect(srv.log.some((l) => l.startsWith('AUTH') || l.startsWith('RCPT'))).toBe(false);
    } finally {
      await srv.close();
    }
  });

  it('başlık enjeksiyonu (CRLF) reddedilir', async () => {
    const srv = await fakeServer();
    try {
      const m = new SmtpMailer(settings(srv.port));
      await expect(m.send({ ...msg, subject: 'x\r\nBcc: kurban@x.com' })).rejects.toThrow(/geçersiz/);
      await expect(m.send({ ...msg, to: 'a@b.com\r\nRCPT TO:<c@d.com>' })).rejects.toThrow(/geçersiz/);
      expect(srv.log).toHaveLength(0);
    } finally {
      await srv.close();
    }
  });

  it('bağlanılamazsa fırlatır; MailService yutar ve false döner (asıl işlem bozulmaz)', async () => {
    const dead = await fakeServer();
    const port = dead.port;
    await dead.close();
    const svc = new MailService({ get: () => 'development' } as never);
    svc.useTransport(new SmtpMailer(settings(port)));
    await expect(svc.send(msg)).resolves.toBe(false);
  });

  it('ileti biçimi: tek satır sonlu başlıklar, base64 gövde 76 karakterlik satırlar', () => {
    const raw = buildMessage('a@b.com', { ...msg, text: 'x'.repeat(500) });
    expect(raw).toMatch(/^From: a@b.com\r\nTo: ali@firma.com\r\nSubject: =\?UTF-8\?B\?/);
    for (const l of raw.split('\r\n')) expect(l.length).toBeLessThanOrEqual(78 + 40);
  });
});

describe('e-posta sağlayıcı seçimi', () => {
  it('SMTP_HOST yoksa LogMailer ve "yapılandırılmamış"; varsa SMTP', () => {
    expect(smtpSettingsFromEnv({})).toBeNull();
    const svc = new MailService({ get: () => 'development' } as never);
    const prev = process.env.SMTP_HOST;
    delete process.env.SMTP_HOST;
    expect(new MailService({ get: () => 'development' } as never).configured).toBe(false);
    process.env.SMTP_HOST = 'smtp.firma.com';
    expect(new MailService({ get: () => 'development' } as never).configured).toBe(true);
    if (prev === undefined) delete process.env.SMTP_HOST; else process.env.SMTP_HOST = prev;
    expect(svc.provider).toBe('log');
  });

  it('ortam değişkenleri: varsayılan portlar, kimlik varsa STARTTLS zorunlu', () => {
    expect(smtpSettingsFromEnv({ SMTP_HOST: 'h' })).toMatchObject({ port: 587, secure: false, requireStarttls: false, from: 'no-reply@h' });
    expect(smtpSettingsFromEnv({ SMTP_HOST: 'h', SMTP_SECURE: 'true' })).toMatchObject({ port: 465, secure: true });
    expect(smtpSettingsFromEnv({ SMTP_HOST: 'h', SMTP_USER: 'u@h', SMTP_PASSWORD: 'p' })).toMatchObject({ requireStarttls: true, from: 'u@h' });
    expect(smtpSettingsFromEnv({ SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_REQUIRE_TLS: 'false' })).toMatchObject({ requireStarttls: false });
  });

  it('üretimde LogMailer iletinin GÖVDESİNİ (bağlantı/belirteç) günlüğe yazmaz', async () => {
    const { Logger } = await import('@nestjs/common');
    const spy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await new LogMailer(true).send({ ...msg, text: 'token=GIZLI' });
    expect(JSON.stringify(spy.mock.calls)).not.toContain('GIZLI');
    expect(log).not.toHaveBeenCalled();
    await new LogMailer(false).send({ ...msg, text: 'token=GIZLI' });
    expect(JSON.stringify(log.mock.calls)).toContain('GIZLI'); // geliştirmede bağlantı günlükte görünür
    spy.mockRestore();
    log.mockRestore();
  });
});
