import { daysLeft, dueKind, localToday, reminderKey, reminderTexts, SubscriptionReminderScheduler } from './subscription-reminder.scheduler';

describe('Abonelik hatırlatması: eşik mantığı', () => {
  it('kalan güne göre en küçük eşik seçilir; 14 günden uzakta hatırlatma yok', () => {
    expect(dueKind(30)).toBeNull();
    expect(dueKind(15)).toBeNull();
    expect(dueKind(14)).toBe('d14');
    expect(dueKind(8)).toBe('d14');
    expect(dueKind(7)).toBe('d7');
    expect(dueKind(2)).toBe('d7');
    expect(dueKind(1)).toBe('d1');
    expect(dueKind(0)).toBe('d1');
    expect(dueKind(-1)).toBe('expired');
  });

  it('kalan gün bitiş günü dahil hesaplanır', () => {
    expect(daysLeft('2026-12-14', '2026-12-07')).toBe(7);
    expect(daysLeft('2026-12-07', '2026-12-07')).toBe(0);
    expect(daysLeft('2026-12-06', '2026-12-07')).toBe(-1);
  });

  it('bugün işletme saat diliminde bulunur (UTC gece yarısına takılmaz)', () => {
    expect(localToday(new Date('2026-12-07T22:30:00Z'), 'Europe/Istanbul')).toBe('2026-12-08');
  });

  it('anahtar bitiş tarihini içerir: süre uzatılınca hatırlatmalar yeniden başlar', () => {
    expect(reminderKey('s1', 'd7', '2026-12-14')).not.toBe(reminderKey('s1', 'd7', '2027-01-14'));
  });

  it('metinler işletme adını, tarihi ve kalan süreyi söyler', () => {
    expect(reminderTexts('Atölye', 'd1', '2026-12-08', 1).subject).toContain('yarın');
    expect(reminderTexts('Atölye', 'd7', '2026-12-14', 7).body).toContain('7 gün sonra');
    expect(reminderTexts('Atölye', 'expired', '2026-12-01', -6).body).toContain('değişiklik yapılamaz');
  });
});

describe('Abonelik hatırlatması: gönderim', () => {
  function make(shops: { id: string; name: string; subscriptionUntil: string | null }[]) {
    const claimed = new Set<string>();
    const mails: { to: string; subject: string }[] = [];
    const notified: string[] = [];
    const repo: any = {
      createQueryBuilder: () => {
        let row: any;
        const qb: any = {
          insert: () => qb,
          values: (r: any) => ((row = r), qb),
          orIgnore: () => qb,
          execute: async () => {
            if (claimed.has(row.key)) return { raw: [] };
            claimed.add(row.key);
            return { raw: [{ id: 'x' }] };
          },
        };
        return qb;
      },
      update: async () => undefined,
    };
    const ds: any = {
      query: async (sql: string) => (/is_admin/.test(sql) ? [{ email: 'yonetici@x.test', full_name: 'Y' }, { email: null, full_name: 'E-postasız' }] : [{ email: 'sahip@x.test', full_name: 'S' }]),
    };
    const sa: any = { forEachShop: async (_l: string, fn: any) => { for (const s of shops) await fn(s); } };
    const mail: any = { send: async (m: any) => (mails.push(m), true) };
    const notif: any = { notify: async (p: any) => void notified.push(p.subject) };
    const cfg: any = { get: () => true };
    return { s: new SubscriptionReminderScheduler(notif, sa, mail, repo, ds, cfg), mails, notified };
  }

  it('eşik başına tek gönderim: aynı gün ikinci çalıştırma yeniden göndermez', async () => {
    const { s, mails } = make([{ id: 's1', name: 'Atölye', subscriptionUntil: '2026-12-14' }]);
    const now = new Date('2026-12-07T10:00:00Z');
    expect((await s.run(now)).sent).toBe(1);
    expect((await s.run(now)).sent).toBe(0);
    // yalnız e-postası olan yöneticiye + sistem sahibine özet
    expect(mails.filter((m) => m.to === 'yonetici@x.test')).toHaveLength(1);
    expect(mails.filter((m) => m.to === 'sahip@x.test')).toHaveLength(1);
  });

  it('sonraki eşik ayrıca gönderilir; uzakta olana ve süresizliğe gönderilmez', async () => {
    const { s, notified } = make([
      { id: 's1', name: 'A', subscriptionUntil: '2026-12-14' },
      { id: 's2', name: 'B', subscriptionUntil: '2027-06-01' },
      { id: 's3', name: 'C', subscriptionUntil: null },
    ]);
    await s.run(new Date('2026-12-07T10:00:00Z'));
    expect(notified).toHaveLength(1);
    await s.run(new Date('2026-12-13T10:00:00Z')); // 1 gün kaldı → d1
    expect(notified).toHaveLength(2);
    await s.run(new Date('2026-12-16T10:00:00Z')); // doldu → expired
    expect(notified).toHaveLength(3);
    await s.run(new Date('2026-12-17T10:00:00Z')); // tekrar yok
    expect(notified).toHaveLength(3);
  });
});
