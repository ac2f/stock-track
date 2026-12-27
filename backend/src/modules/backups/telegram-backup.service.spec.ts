import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { TelegramBackupService } from './telegram-backup.service';

/** Günlük mesaj Türkiye gününe ve saatine göre ilerler; sunucu (Docker) UTC çalışır. */
describe('TelegramBackupService: gün ve saat', () => {
  let dir: string;
  const sent: { method: string; caption: string }[] = [];
  const realFetch = global.fetch;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tg-'));
    sent.length = 0;
    global.fetch = jest.fn(async (url: string, init: { body: FormData | string }) => {
      const body = init.body;
      const caption =
        typeof body === 'string' ? '' : String(body.get('caption') ?? JSON.parse(String(body.get('media') ?? '{}')).caption ?? '');
      sent.push({ method: url.split('/').pop()!, caption });
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 7 } }) };
    }) as never;
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
  });
  afterEach(async () => {
    jest.useRealTimers();
    global.fetch = realFetch;
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('gece yarısından sonra yeni gün başlar ve saat Türkiye saatidir', async () => {
    const service = new TelegramBackupService(
      {
        createBackup: async () => {
          const filePath = path.join(dir, 'y.sql');
          await fs.writeFile(filePath, 'x');
          return { filePath, fileName: 'y.sql', size: 1 };
        },
      } as never,
      { encryptFile: async () => Buffer.from('{}') } as never,
      { getTelegram: async () => ({ botToken: 't', backupChatId: '1' }) } as never,
      { get: () => ({ stateFile: path.join(dir, 'durum.json') }) } as never,
    );
    jest.setSystemTime(new Date('2026-12-26T20:00:00Z')); // 23:00
    expect((await service.runAndSend('auto')).dayKey).toBe('2026-12-26');
    jest.setSystemTime(new Date('2026-12-26T21:30:00Z')); // ertesi gün 00:30
    const next = await service.runAndSend('auto');
    expect(next).toMatchObject({ action: 'created', dayKey: '2026-12-27' });
    const captions = sent.filter((s) => s.method === 'sendDocument').map((s) => s.caption);
    expect(captions[0]).toContain('23:00');
    expect(captions[1]).toContain('00:30');
  });
});
