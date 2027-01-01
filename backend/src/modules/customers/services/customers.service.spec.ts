import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { LedgerEntryType } from '../../../common/enums/ledger-entry-type.enum';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { UserRole } from '../../../common/enums/user-role.enum';
import { CustomerLedgerEntry } from '../entities/customer-ledger-entry.entity';
import { Payment } from '../entities/payment.entity';
import { Cheque } from '../../fiscal/entities/cheque.entity';
import { CustomersService } from './customers.service';

/**
 * Cari ekstresinden yanlış hareketi geri alma (#silme).
 * Yalnızca elle girilen hareketler (ödeme / indirim / manuel) geri alınabilir;
 * işleme-satış-açılış hareketleri kaynak kaydına aittir.
 */
describe('CustomersService — cari hareketi geri alma', () => {
  const CUSTOMER = 'c1';

  function buildService(entry: Partial<CustomerLedgerEntry> | null, cheque: Partial<Cheque> | null = null) {
    const deleted: unknown[] = [];
    const manager = {
      delete: (entity: unknown, criteria: unknown) => {
        deleted.push({ entity, criteria });
        return Promise.resolve({ affected: 1 });
      },
      update: jest.fn(() => Promise.resolve({ affected: 1 })),
    };

    const accountService = {
      lockBalance: jest.fn(() => {
        deleted.push('müşteri kilidi');
        return Promise.resolve(0);
      }),
      recomputeBalances: jest.fn(() => Promise.resolve(120)),
    };
    const paymentsService = {
      remove: jest.fn(() => Promise.resolve({ currentBalance: 999 })),
    };

    const service = new CustomersService(
      { findOne: jest.fn(() => Promise.resolve({ id: CUSTOMER })) } as never,
      {
        findOne: jest.fn(() =>
          Promise.resolve(
            entry
              ? {
                  id: 'e1',
                  customerId: CUSTOMER,
                  entryType: LedgerEntryType.CREDIT,
                  createdAt: new Date(),
                  ...entry,
                }
              : null,
          ),
        ),
      } as never,
      accountService as never,
      paymentsService as never,
      {
        transaction: (cb: (m: unknown) => Promise<unknown>) => cb(manager),
        manager: { findOne: jest.fn(async () => cheque) },
      } as never,
    );

    return { service, paymentsService, accountService, deleted, manager };
  }

  it('indirim hareketini siler ve bakiyeyi yeniden hesaplar', async () => {
    const { service, accountService, deleted } = buildService({
      sourceType: LedgerSourceType.DISCOUNT,
    });

    const result = await service.removeLedgerEntry(CUSTOMER, 'e1', UserRole.OWNER);

    // Müşteri, satır silinmeden önce kilitlenir (aynı anda iki geri alma birbirini düşürmesin).
    expect(deleted).toEqual(['müşteri kilidi', { entity: CustomerLedgerEntry, criteria: { id: 'e1' } }]);
    expect(accountService.recomputeBalances).toHaveBeenCalled();
    expect(result.currentBalance).toBe(120);
  });

  it('borç kapatma indirimi geri alınınca ödeme artık borç kapatma sayılmaz', async () => {
    // Yoksa tahsilat sonradan düzeltilince fark "fazla ödeme" ile yutulur, borç düşmezdi.
    const { service, manager } = buildService({ sourceType: LedgerSourceType.DISCOUNT, sourceId: 'p1' });

    await service.removeLedgerEntry(CUSTOMER, 'e1', UserRole.OWNER);

    expect(manager.update).toHaveBeenCalledWith(Payment, { id: 'p1', customerId: CUSTOMER }, { isDebtClose: false });
  });

  it('ödemeye bağlı hareket için ödemenin kendisini siler', async () => {
    const { service, paymentsService, deleted } = buildService({
      sourceType: LedgerSourceType.PAYMENT,
      sourceId: 'p1',
    });

    const result = await service.removeLedgerEntry(
      CUSTOMER,
      'e1',
      UserRole.EMPLOYEE,
    );

    expect(paymentsService.remove).toHaveBeenCalledWith(
      CUSTOMER,
      'p1',
      UserRole.EMPLOYEE,
    );
    expect(deleted).toEqual([]); // defter satırı ödeme silinirken kalkar
    expect(result.currentBalance).toBe(999);
  });

  it('çek/senet hareketinde "ödeme bulunamadı" demez, evrakın yerini söyler', async () => {
    const entry = { sourceType: LedgerSourceType.PAYMENT, sourceId: 'k1' };
    const open = buildService(entry, { kind: 'cheque', serialNo: 'A1', status: 'in_portfolio' });
    await expect(open.service.removeLedgerEntry(CUSTOMER, 'e1', UserRole.OWNER)).rejects.toThrow(/çek \(No A1\).*Çek\/Senet sayfasından silin/);
    expect(open.paymentsService.remove).not.toHaveBeenCalled();
    const done = buildService(entry, { kind: 'note', serialNo: 'B2', status: 'bounced' });
    await expect(done.service.removeLedgerEntry(CUSTOMER, 'e1', UserRole.OWNER)).rejects.toThrow(/senet \(No B2\).*silinemez/);
  });

  it('işleme/satış kaynaklı hareketi silmeyi reddeder', async () => {
    const { service } = buildService({ sourceType: LedgerSourceType.PROCESSING });

    await expect(
      service.removeLedgerEntry(CUSTOMER, 'e1', UserRole.OWNER),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('manuel hareketi yalnızca işletme sahibi geri alabilir', async () => {
    const { service } = buildService({
      sourceType: LedgerSourceType.MANUAL_ADJUSTMENT,
    });

    await expect(
      service.removeLedgerEntry(CUSTOMER, 'e1', UserRole.EMPLOYEE),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('çalışan 3 günden eski hareketi geri alamaz', async () => {
    const { service } = buildService({
      sourceType: LedgerSourceType.DISCOUNT,
      createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
    });

    await expect(
      service.removeLedgerEntry(CUSTOMER, 'e1', UserRole.EMPLOYEE),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

/**
 * Ekstre dönemi: varsayılan olarak borcun en son kapandığı andan bugüne.
 * "Kapanma", yürüyen bakiyenin sıfıra indiği harekettir (tahsilatla ya da
 * indirimle fark etmez). Dönem başındaki bakiye devir olarak döner.
 */
describe('CustomersService — ekstre dönemi', () => {
  /** Kronolojik defter: [tarih, tip, tutar] → yürüyen bakiye hesaplanır. */
  function buildService(rows: [string, 'debit' | 'credit', number][]) {
    let running = 0;
    const entries = rows.map(([date, entryType, amount], i) => {
      running += entryType === 'debit' ? amount : -amount;
      return {
        id: `e${i}`,
        occurredAt: new Date(date),
        entryType,
        amount,
        balanceAfter: Math.round(running * 100) / 100,
        sourceType: LedgerSourceType.PROCESSING,
      };
    });

    const service = new CustomersService(
      { findOne: jest.fn(() => Promise.resolve({ id: 'c1' })) } as never,
      {} as never,
      { listLedger: jest.fn(() => Promise.resolve(entries)) } as never,
      {} as never,
      { manager: { find: jest.fn(async () => []) } } as never,
    );
    return service;
  }

  // 1000 borç → 1000 ödeme (bakiye 0 = borç kapandı) → 300 + 200 yeni borç.
  const LEDGER: [string, 'debit' | 'credit', number][] = [
    ['2026-01-10', 'debit', 1000],
    ['2026-02-05', 'credit', 1000],
    ['2026-03-01', 'debit', 300],
    ['2026-03-20', 'debit', 200],
  ];

  it('yalnız bitiş günü verilince o günden sonraki kapatma ekstreyi boşaltmaz', async () => {
    const s = await buildService(LEDGER).getStatement('c1', { to: '2026-01-31', scope: 'since-settlement' });
    expect(s.entries).toHaveLength(1);
    expect(s.closingBalance).toBe(1000);
  });

  it('varsayılan olarak son borç kapatmadan sonrasını gösterir', async () => {
    const service = buildService(LEDGER);

    const s = await service.getStatement('c1');

    expect(s.scope).toBe('since-settlement');
    expect(s.lastSettledAt).toBe(new Date('2026-02-05').toISOString());
    expect(s.entries.map((e) => Number(e.amount))).toEqual([300, 200]);
    expect(s.openingBalance).toBe(0); // kapanmıştı
    expect(s.closingBalance).toBe(500);
    expect(s.hasEarlier).toBe(true);
  });

  it('scope=all tüm geçmişi verir', async () => {
    const service = buildService(LEDGER);

    const s = await service.getStatement('c1', { scope: 'all' });

    expect(s.scope).toBe('all');
    expect(s.entries).toHaveLength(4);
    expect(s.hasEarlier).toBe(false);
    expect(s.openingBalance).toBe(0);
  });

  it('tarih aralığı seçilince kapanmadan öncesi de görülebilir', async () => {
    const service = buildService(LEDGER);

    const s = await service.getStatement('c1', {
      from: '2026-01-01',
      to: '2026-02-28',
    });

    expect(s.scope).toBe('custom');
    expect(s.entries.map((e) => Number(e.amount))).toEqual([1000, 1000]);
    expect(s.closingBalance).toBe(0);
  });

  it('dönem ortasından başlarken devir bakiyesi verir', async () => {
    const service = buildService(LEDGER);

    const s = await service.getStatement('c1', { from: '2026-03-15' });

    expect(s.entries.map((e) => Number(e.amount))).toEqual([200]);
    expect(s.openingBalance).toBe(300); // 2026-03-01 borcu devreder
    expect(s.closingBalance).toBe(500);
    expect(s.hasEarlier).toBe(true);
  });

  it('bitiş tarihi o günün tamamını kapsar', async () => {
    const service = buildService(LEDGER);

    const s = await service.getStatement('c1', {
      scope: 'all',
      to: '2026-03-01',
    });

    expect(s.entries).toHaveLength(3);
    expect(s.closingBalance).toBe(300);
  });

  it('gün sınırları Türkiye saatine göredir: gece yarısından sonraki iş ertesi günün ekstresine girer', async () => {
    const service = buildService([
      ['2026-03-20T00:30:00+03:00', 'debit', 100],
      ['2026-03-21T00:30:00+03:00', 'debit', 50],
    ]);
    const s = await service.getStatement('c1', { from: '2026-03-20', to: '2026-03-20' });
    expect(s.entries.map((e) => Number(e.amount))).toEqual([100]);
  });

  it('borç hiç kapanmamışsa tüm geçmişi gösterir', async () => {
    const service = buildService([
      ['2026-01-10', 'debit', 1000],
      ['2026-02-05', 'credit', 400],
    ]);

    const s = await service.getStatement('c1');

    expect(s.scope).toBe('all');
    expect(s.lastSettledAt).toBeNull();
    expect(s.entries).toHaveLength(2);
  });
});


describe('CustomersService.remove (KVKK / mali kayıt korunumu)', () => {
  function build(counts: { ledger?: number; sales?: number; stock?: number; cheques?: number }) {
    const calls: { op: string; entity: string; arg: unknown }[] = [];
    const manager = {
      count: (entity: { name: string }) =>
        Promise.resolve(entity.name === 'CustomerLedgerEntry' ? (counts.ledger ?? 0) : entity.name === 'Sale' ? (counts.sales ?? 0) : entity.name === 'StockLevel' ? (counts.stock ?? 0) : entity.name === 'Cheque' ? (counts.cheques ?? 0) : 0),
      update: (entity: { name: string }, _w: unknown, set: unknown) => (calls.push({ op: 'update', entity: entity.name, arg: set }), Promise.resolve()),
      query: (sql: string) => (calls.push({ op: 'sql', entity: /UPDATE (\w+)/.exec(sql)?.[1] ?? '', arg: sql }), Promise.resolve()),
      delete: (entity: { name: string }, w: unknown) => (calls.push({ op: 'delete', entity: entity.name, arg: w }), Promise.resolve()),
    };
    const service = new CustomersService(
      { findOne: jest.fn(() => Promise.resolve({ id: 'abcdef12-0000', name: 'Ali' })) } as never,
      {} as never, {} as never, {} as never,
      { transaction: (cb: (m: unknown) => Promise<unknown>) => cb(manager) } as never,
    );
    return { service, calls };
  }

  it('hareketi olan müşteri silinmez; kişisel bilgiler temizlenir, mali kayıtlara dokunulmaz', async () => {
    const { service, calls } = build({ sales: 2 });
    const res = await service.remove('abcdef12-0000');
    expect(res.mode).toBe('anonymized');
    expect(calls.some((c) => c.op === 'delete')).toBe(false);
    const set = calls.find((c) => c.op === 'update' && c.entity === 'Customer')!.arg as Record<string, unknown>;
    expect(set).toMatchObject({ name: 'Silinmiş müşteri #abcdef12', phone: null, email: null, address: null, taxNumber: null, isActive: false });
    expect(set.anonymizedAt).toBeInstanceOf(Date);
    expect(calls.filter((c) => c.op !== 'sql').map((c) => c.entity)).toEqual(['Customer']); // satış/tahsilat/defter hiç silinmedi
  });

  it.each([{ stock: 1 }, { cheques: 1 }])('emanet malzemesi ya da çeki olan müşteri silinmez: %j', async (counts) => {
    expect((await build(counts).service.remove('abcdef12-0000')).mode).toBe('anonymized');
  });

  it.each([{}, { sales: 1 }])('silinen ya da anonimleşen carinin müşteri hesabı bağı kapanır: %j', async (counts) => {
    const { service, calls } = build(counts);
    await service.remove('abcdef12-0000');
    expect(calls.some((c) => c.entity === 'customer_account_links')).toBe(true);
    // Kişisel bilginin öteki tablolardaki kopyaları (bildirim metni, randevu adresi, prova onayı).
    for (const t of ['customer_notice_log', 'field_appointments', 'field_proofs', 'notifications']) {
      expect(calls.some((c) => c.entity === t)).toBe(true);
    }
  });

  it('hareketsiz müşteri gerçekten silinir', async () => {
    const { service, calls } = build({});
    expect((await service.remove('abcdef12-0000')).mode).toBe('deleted');
    expect(calls.filter((c) => c.op !== 'sql')).toEqual([{ op: 'delete', entity: 'Customer', arg: { id: 'abcdef12-0000' } }]);
  });
});

describe('CustomersService.applyDiscount', () => {
  function build(debt: number) {
    const applyCredit = jest.fn((_m: unknown, _i: { amount: number }) => Promise.resolve(0));
    const service = new CustomersService(
      { findOne: jest.fn(() => Promise.resolve({ id: 'c1' })) } as never,
      {} as never,
      { lockBalance: jest.fn(() => Promise.resolve(debt)), lockBalances: jest.fn(() => Promise.resolve({ TRY: debt })), applyCredit } as never,
      {} as never,
      { transaction: (cb: (m: unknown) => unknown) => cb({ findOneOrFail: async () => ({ id: 'c1' }) }) } as never,
    );
    return { service, applyCredit };
  }

  it('küsuratı indirim olarak yazar', async () => {
    const { service, applyCredit } = build(12347.6);
    await service.applyDiscount('c1', { amount: 47.6, expectedBalance: 12347.6 });
    expect(applyCredit.mock.calls[0][1]).toMatchObject({ amount: 47.6, sourceType: LedgerSourceType.DISCOUNT, description: 'İndirim' });
  });

  it('borcu aşan, borçsuz müşteriye ya da değişmiş bakiyeye yazılmaz', async () => {
    for (const [debt, dto] of [
      [100, { amount: 100.01 }],
      [0, { amount: 1 }],
      [-50, { amount: 1 }],
      [90, { amount: 5, expectedBalance: 100 }],
    ] as const) {
      const { service, applyCredit } = build(debt);
      await expect(service.applyDiscount('c1', dto)).rejects.toThrow();
      expect(applyCredit).not.toHaveBeenCalled();
    }
  });
});
