import { randomUUID } from 'crypto';
import * as net from 'net';
import * as tls from 'tls';
import { MailMessage, MailTransport, SmtpSettings } from './mail.types';

/** Başlık değerlerinde satır sonu = başlık enjeksiyonu: reddedilir. */
function assertNoCrlf(value: string, what: string): void {
  if (/[\r\n\0]/.test(value)) throw new Error(`${what} geçersiz karakter içeriyor.`);
}

/** Adres kısmı ("Ad <a@b.c>" ya da "a@b.c" → "a@b.c"). */
export function bareAddress(addr: string): string {
  const m = /<([^<>]+)>\s*$/.exec(addr);
  return (m ? m[1] : addr).trim();
}

function encodeHeader(value: string): string {
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

/** RFC 5322 ileti: UTF-8 gövde base64 (satır uzunluğu sınırına ve nokta kaçışına takılmaz). */
export function buildMessage(from: string, msg: MailMessage, now = new Date()): string {
  assertNoCrlf(from, 'Gönderen');
  assertNoCrlf(msg.to, 'Alıcı');
  assertNoCrlf(msg.subject, 'Konu');
  // Görünen ad: tırnaklı ve gerekirse RFC 2047 kodlu; adres kısmı SMTP_FROM'dan gelir (alan adı hizalaması SPF/DKIM için).
  let fromHeader = from;
  if (msg.fromName) {
    assertNoCrlf(msg.fromName, 'Gönderen adı');
    const name = msg.fromName.replace(/["\\<>]/g, '').trim().slice(0, 80);
    if (name) fromHeader = `${/^[\x20-\x7e]*$/.test(name) ? `"${name}"` : encodeHeader(name)} <${bareAddress(from)}>`;
  }
  const extra: string[] = [];
  if (msg.replyTo) {
    assertNoCrlf(msg.replyTo, 'Yanıt adresi');
    extra.push(`Reply-To: ${msg.replyTo}`);
  }
  for (const [k, v] of Object.entries(msg.headers ?? {})) {
    if (!/^[A-Za-z][A-Za-z0-9-]{0,40}$/.test(k)) throw new Error('Başlık adı geçersiz.');
    assertNoCrlf(v, `Başlık ${k}`);
    extra.push(`${k}: ${v}`);
  }
  const domain = bareAddress(from).split('@')[1] ?? 'localhost';
  const body = Buffer.from(msg.text, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
  return [
    `From: ${fromHeader}`,
    `To: ${msg.to}`,
    ...extra,
    `Subject: ${encodeHeader(msg.subject)}`,
    `Date: ${now.toUTCString()}`,
    `Message-ID: <${randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
    '',
  ].join('\r\n');
}

interface Reply {
  code: number;
  lines: string[];
}

/** Satır satır SMTP yanıtı okuyucu (çok satırlı "250-..." yanıtlarını birleştirir). */
class Conn {
  private buf = '';
  private waiters: ((r: Reply) => void)[] = [];
  private lines: string[] = [];
  private failure?: Error;
  private onFail: ((e: Error) => void)[] = [];

  public socket!: net.Socket;

  constructor(socket: net.Socket) {
    this.attach(socket);
  }

  attach(socket: net.Socket): void {
    // STARTTLS: TLS sarmalayıcı ham soketin akışını devralır; eski dinleyici aynı baytları okumasın.
    if (this.socket && this.socket !== socket) this.socket.removeAllListeners('data');
    this.socket = socket;
    this.buf = '';
    socket.setEncoding('utf8');
    socket.on('data', (d: string) => this.onData(d));
    socket.on('error', (e) => this.fail(e));
    socket.on('close', () => this.fail(new Error('SMTP bağlantısı kapandı.')));
  }

  private fail(e: Error): void {
    this.failure ??= e;
    for (const f of this.onFail.splice(0)) f(e);
  }

  private onData(d: string): void {
    this.buf += d;
    let i: number;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).replace(/\r$/, '');
      this.buf = this.buf.slice(i + 1);
      this.lines.push(line);
      // Son satır: "NNN metin" (üçüncü karakterden sonra boşluk). "NNN-" devam eder.
      if (/^\d{3}( |$)/.test(line)) {
        const reply: Reply = { code: Number(line.slice(0, 3)), lines: this.lines.splice(0) };
        this.waiters.shift()?.(reply);
      }
    }
  }

  read(): Promise<Reply> {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure);
      this.waiters.push(resolve);
      this.onFail.push(reject);
    });
  }

  write(data: string): void {
    this.socket.write(data);
  }
}

/**
 * Bağımlılıksız küçük SMTP istemcisi (node net/tls): SMTPS ya da STARTTLS, AUTH PLAIN / LOGIN.
 * Tek ileti için bağlanır, gönderir, kapatır (kimlik e-postaları seyrek ve küçüktür).
 */
export class SmtpMailer implements MailTransport {
  readonly kind = 'smtp' as const;

  constructor(private readonly s: SmtpSettings) {}

  async send(msg: MailMessage): Promise<void> {
    const raw = buildMessage(this.s.from, msg);
    const rcpt = bareAddress(msg.to);
    const sender = bareAddress(this.s.from);
    if (!/^[^\s<>]+@[^\s<>]+$/.test(rcpt) || !/^[^\s<>]+@[^\s<>]+$/.test(sender)) throw new Error('Adres geçersiz.');

    const socket = await this.connect();
    const conn = new Conn(socket);
    const timer = setTimeout(() => conn.socket.destroy(new Error('SMTP zaman aşımı.')), this.s.timeoutMs);
    try {
      const expect = async (codes: number[], what: string): Promise<Reply> => {
        const r = await conn.read();
        if (!codes.includes(r.code)) throw new Error(`SMTP ${what} reddedildi (${r.code}).`);
        return r;
      };
      const cmd = async (line: string, codes: number[], what: string): Promise<Reply> => {
        conn.write(`${line}\r\n`);
        return expect(codes, what);
      };

      await expect([220], 'karşılama');
      const ehloName = 'stocktrack.local';
      let ehlo = await cmd(`EHLO ${ehloName}`, [250], 'EHLO');
      const caps = (r: Reply) => r.lines.map((l) => l.slice(4).toUpperCase());

      if (!this.s.secure) {
        if (caps(ehlo).includes('STARTTLS')) {
          await cmd('STARTTLS', [220], 'STARTTLS');
          const secured = await new Promise<tls.TLSSocket>((resolve, reject) => {
            const t = tls.connect(
              { socket: conn.socket, servername: this.s.host, rejectUnauthorized: this.s.rejectUnauthorized },
              () => resolve(t),
            );
            t.once('error', reject);
          });
          conn.attach(secured);
          ehlo = await cmd(`EHLO ${ehloName}`, [250], 'EHLO');
        } else if (this.s.requireStarttls) {
          throw new Error('Sunucu STARTTLS sunmuyor; düz bağlantıda kimlik bilgisi/ileti gönderilmez.');
        }
      }

      if (this.s.user) {
        const auth = caps(ehlo).find((c) => c.startsWith('AUTH'))?.split(/\s+/) ?? [];
        if (auth.includes('PLAIN')) {
          const tok = Buffer.from(`\0${this.s.user}\0${this.s.password}`, 'utf8').toString('base64');
          await cmd(`AUTH PLAIN ${tok}`, [235], 'AUTH');
        } else if (auth.includes('LOGIN')) {
          await cmd('AUTH LOGIN', [334], 'AUTH');
          await cmd(Buffer.from(this.s.user).toString('base64'), [334], 'AUTH');
          await cmd(Buffer.from(this.s.password).toString('base64'), [235], 'AUTH');
        } else {
          throw new Error('Sunucu PLAIN/LOGIN kimlik doğrulamasını sunmuyor.');
        }
      }

      await cmd(`MAIL FROM:<${sender}>`, [250], 'MAIL FROM');
      await cmd(`RCPT TO:<${rcpt}>`, [250, 251], 'RCPT TO');
      await cmd('DATA', [354], 'DATA');
      // Nokta kaçışı (gövde base64 olsa da başlıklar için güvenli).
      conn.write(`${raw.replace(/^\./gm, '..')}\r\n.\r\n`);
      await expect([250], 'ileti');
      try {
        conn.write('QUIT\r\n');
      } catch {
        /* kapanış zaten bitti */
      }
    } finally {
      clearTimeout(timer);
      conn.socket.destroy();
    }
  }

  private connect(): Promise<net.Socket> {
    return new Promise((resolve, reject) => {
      const done = (s: net.Socket) => {
        s.setTimeout(0);
        resolve(s);
      };
      const s = this.s.secure
        ? tls.connect({ host: this.s.host, port: this.s.port, servername: this.s.host, rejectUnauthorized: this.s.rejectUnauthorized }, () => done(s))
        : net.connect({ host: this.s.host, port: this.s.port }, () => done(s));
      s.setTimeout(this.s.timeoutMs, () => s.destroy(new Error('SMTP bağlantı zaman aşımı.')));
      s.once('error', reject);
    });
  }
}
