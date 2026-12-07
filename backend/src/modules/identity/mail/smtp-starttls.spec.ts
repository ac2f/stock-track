import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import * as net from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import * as tls from 'tls';
import { SmtpMailer } from './smtp-client';

function openssl(dir: string): { key: string; cert: string } | null {
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem'), '-days', '2', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });
    return { key: readFileSync(join(dir, 'k.pem'), 'utf8'), cert: readFileSync(join(dir, 'c.pem'), 'utf8') };
  } catch {
    return null; // openssl yoksa sınama atlanır
  }
}

/** STARTTLS sunan sahte sunucu: TLS'e geçtikten sonra AUTH ve ileti yalnız şifreli kanalda gelir. */
describe('SMTP STARTTLS', () => {
  const dir = mkdtempSync(join(tmpdir(), 'st-smtp-'));
  const creds = openssl(dir);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const maybe = creds ? it : it.skip;

  maybe('STARTTLS ile şifreli kanala geçer, kimlik ve ileti yalnız TLS üzerinde gönderilir', async () => {
    const seen: { plain: string[]; secure: string[] } = { plain: [], secure: [] };
    const server = net.createServer((raw) => {
      let sock: net.Socket = raw;
      let secure = false;
      let inData = false;
      let buf = '';
      const on = (s: net.Socket) => {
        s.setEncoding('utf8');
        s.on('error', () => undefined);
        s.on('data', (d: string) => {
          buf += d;
          let i: number;
          while ((i = buf.indexOf('\r\n')) >= 0) {
            const line = buf.slice(0, i);
            buf = buf.slice(i + 2);
            if (inData) { if (line === '.') { inData = false; s.write('250 ok\r\n'); } continue; }
            (secure ? seen.secure : seen.plain).push(line);
            if (/^EHLO/.test(line)) s.write(secure ? '250-h\r\n250 AUTH PLAIN\r\n' : '250-h\r\n250 STARTTLS\r\n');
            else if (line === 'STARTTLS') {
              s.write('220 hazir\r\n');
              s.removeAllListeners('data');
              buf = '';
              secure = true;
              sock = new tls.TLSSocket(raw, { isServer: true, key: creds!.key, cert: creds!.cert });
              on(sock);
            } else if (/^AUTH PLAIN/.test(line)) s.write('235 ok\r\n');
            else if (/^(MAIL FROM|RCPT TO)/.test(line)) s.write('250 ok\r\n');
            else if (line === 'DATA') { inData = true; s.write('354 go\r\n'); }
            else if (line === 'QUIT') s.end('221 bye\r\n');
          }
        });
      };
      on(sock);
      sock.write('220 hi\r\n');
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;
    try {
      await new SmtpMailer({
        host: '127.0.0.1', port, secure: false, requireStarttls: true, user: 'u', password: 'p',
        from: 'no-reply@firma.com', rejectUnauthorized: false, timeoutMs: 5000,
      }).send({ to: 'ali@firma.com', subject: 'Deneme', text: 'merhaba' });
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
    expect(seen.plain.some((l) => l.startsWith('AUTH'))).toBe(false); // kimlik düz kanalda gitmedi
    expect(seen.plain).toEqual(expect.arrayContaining(['STARTTLS']));
    expect(seen.secure.some((l) => l.startsWith('AUTH PLAIN'))).toBe(true);
    expect(seen.secure).toEqual(expect.arrayContaining(['MAIL FROM:<no-reply@firma.com>', 'RCPT TO:<ali@firma.com>']));
  });
});
