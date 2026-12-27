import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { SalesService } from './sales.service';

/** Satış geri alınınca tabaka: yalnız gerçekten düşen ebat iade edilir. */
describe('SalesService.reverseSale — tabaka iadesi', () => {
  async function run(item: Record<string, unknown>) {
    const restoreSheet = jest.fn();
    const manager = {
      findOne: jest.fn(async (_e: unknown, o: { where: { id: string } }) =>
        o.where.id === 's1'
          ? { id: 's1', warehouseId: 'w1', items: [{ plateId: 'p1', heightMm: 3000, quantity: 1, ...item }] }
          : { id: 'p1', measurementType: MeasurementType.AREA },
      ),
      delete: jest.fn(),
    };
    const service = Object.create(SalesService.prototype) as SalesService;
    Object.assign(service, { platesService: { restoreSheet }, accountService: { removeBySource: jest.fn() } });
    await service.reverseSale(manager as never, 's1');
    return restoreSheet;
  }

  it('tabaka önceki satırda tükendiği için hiç düşmeyen kalem tabakayı büyütmez', async () => {
    // Yeni kayıtta düşen ebat boş, consumedQuantity satılan adettir.
    expect(await run({ consumedWidthMm: null, consumedHeightMm: null, consumedQuantity: 1 })).not.toHaveBeenCalled();
  });

  it('düşen ebadı olan kalem o kadar iade edilir', async () => {
    const r = await run({ consumedHeightMm: 1200, consumedQuantity: 0 });
    expect(r.mock.calls[0].slice(0, 3)).toEqual(['p1', 0, 1200]);
  });

  it('izlenmeyen eski satışta satılan boy iade edilir', async () => {
    const r = await run({ consumedQuantity: 0 });
    expect(r.mock.calls[0].slice(0, 3)).toEqual(['p1', 0, 3000]);
  });
});
