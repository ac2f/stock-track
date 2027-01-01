import { ProcessingStatus } from '../../../common/enums/processing-status.enum';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import { MaterialSize } from '../../materials/entities/material-size.entity';
import { StockLevel } from '../../materials/entities/stock-level.entity';
import { ProcessingJob } from '../entities/processing-job.entity';
import { StockMovement } from '../../stock/entities/stock-movement.entity';
import { ProcessingService } from './processing.service';

/** İş durumu değişince stok ve cari: ne kadar düştüyse o kadar iade, bitmiş iş bir daha bitmez. */
describe('ProcessingService — durum, stok ve borç', () => {
  function build(job: Partial<ProcessingJob>, opts: { level?: number; holder?: string; owned?: number; plateTotal?: number; sheet?: boolean; plate?: object } = {}) {
    const row = {
      id: 'j1', plateId: 'p1', warehouseId: 'w1', customerId: 'c1', quantity: 5, billingUnit: MeasurementType.PIECE,
      quantityValue: 5, baseTotalCost: 50, totalCost: 50, extraCost: 0, currency: 'TRY', status: ProcessingStatus.PENDING,
      billOnCompletion: true, isBilled: false, stockConsumed: false, consumedQuantity: 0, processedAt: new Date(),
      ...job,
    } as ProcessingJob;
    const manager = {
      findOne: jest.fn(async (e: unknown, q?: { where?: { warehouseId?: string; ownerCustomerId?: unknown } }) => {
        if (e === ProcessingJob) return row;
        if (e === MaterialPlate) return { id: 'p1', name: 'LED', templateId: 't1', measurementType: opts.sheet ? MeasurementType.AREA : MeasurementType.PIECE, quantityInStock: opts.plateTotal ?? 0, ...opts.plate };
        if (e === StockLevel && opts.owned) return typeof q?.where?.ownerCustomerId === 'string' ? { quantity: opts.owned } : null;
        if (e === StockMovement) return opts.owned ? { ownerCustomerId: row.customerId } : null;
        if (e === StockLevel && q?.where?.warehouseId === 'other') return { quantity: 5 };
        if (e === StockLevel) return opts.level == null ? null : { quantity: opts.level };
        if (e === MaterialSize) return (opts.plate as { size?: object } | undefined)?.size ?? null;
        return null;
      }),
      save: jest.fn(async (x: unknown) => x),
      delete: jest.fn(async () => undefined),
      update: jest.fn(async () => undefined),
      softDelete: jest.fn(async () => undefined),
    };
    const plates = { adjustStock: jest.fn(), restoreSheet: jest.fn(), consume: jest.fn(async () => ({ widthReducedMm: 0, heightReducedMm: 2000 })), create: jest.fn(), withdrawOffcuts: jest.fn() };
    const account = { applyDebit: jest.fn(), applyCredit: jest.fn(), removeBySource: jest.fn(), recomputeBalances: jest.fn(), updateBySource: jest.fn(), sourceCurrency: jest.fn(async () => 'TRY') };
    const service = Object.create(ProcessingService.prototype) as ProcessingService;
    Object.assign(service, {
      dataSource: { transaction: (cb: (m: unknown) => unknown) => cb(manager) },
      platesService: plates,
      accountService: account,
      currencyService: { baseCurrency: 'TRY', convert: async (amount: number) => ({ amount, rate: 1 }) },
      warehousesService: { resolveDefault: async () => ({ id: opts.holder ?? row.warehouseId }) },
      logger: { warn: jest.fn() },
    });
    return { service, plates, account, row, manager };
  }
  const consumedNone = { status: ProcessingStatus.COMPLETED, stockConsumed: true, consumedQuantity: 0, isBilled: true };

  it('stok yetmediği için hiç düşmeyen iş silinince stok yoktan var olmaz', async () => {
    const { service, plates } = build(consumedNone);
    await service.remove('j1');
    expect(plates.adjustStock).not.toHaveBeenCalled();
  });

  it('aynı iş iptal edilince de stok eklenmez', async () => {
    const { service, plates } = build(consumedNone);
    await service.setStatus('j1', ProcessingStatus.CANCELLED);
    expect(plates.adjustStock).not.toHaveBeenCalled();
  });

  it('kalan parça işe bağlanır; iş iptal edilince ya da silinince o parça da stoktan çıkar', async () => {
    const done = build({ widthMm: 1000, heightMm: 2000 }, { sheet: true });
    await done.service.setStatus('j1', ProcessingStatus.COMPLETED, { offcutWidthMm: 500, offcutHeightMm: 2000 });
    expect((done.plates.create.mock.calls as unknown[][])[0][2]).toMatchObject({ type: 'initial', refType: 'processing_job', refId: 'j1' });

    const cut = { status: ProcessingStatus.COMPLETED, stockConsumed: true, consumedHeightMm: 2000, isBilled: true };
    const cancelled = build(cut, { sheet: true });
    await cancelled.service.setStatus('j1', ProcessingStatus.CANCELLED);
    expect(cancelled.plates.withdrawOffcuts).toHaveBeenCalledWith(cancelled.manager, 'j1');
    const removed = build(cut, { sheet: true });
    await removed.service.remove('j1');
    expect(removed.plates.withdrawOffcuts).toHaveBeenCalledWith(removed.manager, 'j1');
  });

  describe('kalan parça kesildiği malzemenin özelliklerini taşır', () => {
    const plate = { brandId: 'b1', colorId: 'r1', thicknessId: 'k10', sizeId: 's1', variant: 'Dökme', size: { id: 's1', widthMm: 1220, heightMm: 2440 } };
    const finish = async (w: number, h: number, fail = false) => {
      const b = build({ widthMm: 1000, heightMm: 2000 }, { sheet: true, plate });
      if (fail) b.plates.create.mockRejectedValueOnce(new Error('Marka bulunamadı.') as never);
      await b.service.setStatus('j1', ProcessingStatus.COMPLETED, { offcutWidthMm: w, offcutHeightMm: h });
      return (b.plates.create.mock.calls as unknown[][]).map((c) => c[0]);
    };

    it('marka, renk, kalınlık, varyant ve tam tabaka ebadı', async () => {
      expect((await finish(500, 2000))[0]).toMatchObject({
        templateId: 't1', brandId: 'b1', colorId: 'r1', thicknessId: 'k10', variant: 'Dökme', sizeId: 's1', widthMm: 500, heightMm: 2000,
      });
    });

    it('yan yazılan ölçü tabakaya çevrilerek sığdırılır', async () => {
      expect((await finish(2440, 300))[0]).toMatchObject({ sizeId: 's1', widthMm: 300, heightMm: 2440 });
    });

    it('özellik artık katalogda yoksa parça yine de stoğa girer', async () => {
      const calls = await finish(500, 2000, true);
      expect(calls).toHaveLength(2);
      expect(calls[1]).toMatchObject({ templateId: 't1', widthMm: 500 });
      expect(calls[1]).not.toHaveProperty('brandId');
    });
  });

  describe('rulo/şerit işi stoktan metreyle düşer', () => {
    const roll = { plate: { measurementType: MeasurementType.LENGTH }, plateTotal: 50, level: 50 };
    const finish = async (job: object, opts: object = {}) => {
      const b = build({ billingUnit: MeasurementType.LENGTH, ...job }, { ...roll, ...opts });
      await b.service.setStatus('j1', ProcessingStatus.COMPLETED);
      return [(b.plates.adjustStock.mock.calls as unknown[][])[0][2], b.row.consumedQuantity];
    };
    it('uzunluk × adet; rulodakinden çoksa kalan kadar', async () => {
      expect(await finish({ quantity: 1, lengthM: '12.0000' })).toEqual([-12, 12]);
      expect(await finish({ quantity: 3, lengthM: 2.5 })).toEqual([-7.5, 7.5]);
      expect(await finish({ quantity: 1, lengthM: 12 }, { level: 8 })).toEqual([-8, 8]);
    });
    it('uzunluğu bilinmeyen işte ve adetli malzemede adet düşer', async () => {
      expect(await finish({ quantity: 4, lengthM: null })).toEqual([-4, 4]);
      expect(await finish({ quantity: 2, lengthM: 3 }, { plate: { measurementType: MeasurementType.PIECE } })).toEqual([-2, 2]);
    });
  });

  it('kısmen düşen iş silinince yalnız düşen kadarı iade edilir', async () => {
    const { service, plates } = build({ ...consumedNone, consumedQuantity: 2 });
    await service.remove('j1');
    expect(plates.adjustStock.mock.calls[0][2]).toBe(2);
  });

  it('malzeme başka depodaysa iş tamamlanınca oradan düşer ve iptalde oraya döner', async () => {
    const { service, plates, row } = build({ quantity: 2 }, { level: 0, plateTotal: 5, holder: 'other' });
    await service.setStatus('j1', ProcessingStatus.COMPLETED);
    expect((plates.adjustStock.mock.calls as unknown[][])[0].slice(0, 3)).toEqual(['p1', 'other', -2]);
    expect(row).toMatchObject({ status: ProcessingStatus.COMPLETED, warehouseId: 'other', consumedQuantity: 2 });
  });

  it('müşterinin getirdiği malzeme işlenince müşterinin stoğundan düşer, iptalde oraya döner', async () => {
    const { service, plates, row } = build({ quantity: 3 }, { owned: 10 });
    await service.setStatus('j1', ProcessingStatus.COMPLETED);
    await service.setStatus('j1', ProcessingStatus.CANCELLED);
    const calls = (plates.adjustStock.mock.calls as unknown[][]).map((c) => [c[2], c[3]]);
    expect(row.customerId).toBeTruthy();
    expect(calls).toEqual([[-3, row.customerId], [3, row.customerId]]);
  });

  it('malzeme hiçbir depoda yoksa iş yine tamamlanır, olmayan düşülmez', async () => {
    const { service, plates, row } = build({}, { level: 0, plateTotal: 5 });
    await service.setStatus('j1', ProcessingStatus.COMPLETED);
    expect(plates.adjustStock).not.toHaveBeenCalled();
    expect(row.status).toBe(ProcessingStatus.COMPLETED);
  });

  it('bitmiş iş ikinci kez bitirilince hiçbir şey değişmez (kalan parça da ikinci kez eklenmez)', async () => {
    const { service, plates, account, row } = build({ ...consumedNone }, { sheet: true });
    await service.setStatus('j1', ProcessingStatus.COMPLETED, { offcutWidthMm: 100, offcutHeightMm: 100 });
    expect(plates.create).not.toHaveBeenCalled();
    expect(account.applyDebit).not.toHaveBeenCalled();
    expect(row.totalCost).toBe(50);
  });

  it('bitmiş iş başka tutarla yeniden bitirilemez, eski ekrandan kuyruğa da dönmez', async () => {
    const { service, row } = build({ ...consumedNone });
    await expect(service.setStatus('j1', ProcessingStatus.COMPLETED, { finalAmount: 35 })).rejects.toThrow('zaten tamamlanmış');
    await expect(service.setStatus('j1', ProcessingStatus.IN_PROGRESS)).rejects.toThrow('zaten tamamlanmış');
    expect(row.status).toBe(ProcessingStatus.COMPLETED);
  });

  it('borcu geri alınan iptal iş yeniden bitirilirse borç yeniden yazılır', async () => {
    const { service, account } = build({ status: ProcessingStatus.COMPLETED, isBilled: true, billOnCompletion: false, warehouseId: undefined });
    await service.setStatus('j1', ProcessingStatus.CANCELLED);
    await service.setStatus('j1', ProcessingStatus.COMPLETED);
    expect(account.applyCredit).toHaveBeenCalledTimes(1);
    expect(account.applyDebit).toHaveBeenCalledTimes(1);
  });

  it('söz verilen gün yazılır, boşaltılır; verilmeyince dokunulmaz ve kayıt kilitlenerek okunur', async () => {
    const { service, row, manager } = build({});
    await service.update('j1', { promisedDate: '2026-12-29' });
    expect(row.promisedDate).toBe('2026-12-29');
    await service.update('j1', { note: 'acele' });
    expect(row.promisedDate).toBe('2026-12-29');
    await service.update('j1', { promisedDate: null });
    expect(row.promisedDate).toBeNull();
    const calls = manager.findOne.mock.calls as unknown as [unknown, { lock?: { mode: string } }][];
    expect(calls.every(([, o]) => o.lock?.mode === 'for_no_key_update')).toBe(true);
  });
});
