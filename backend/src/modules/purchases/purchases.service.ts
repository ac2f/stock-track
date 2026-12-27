import { linkMovements } from '../stock/stock-ledger';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, FindOptionsWhere, IsNull, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import {
  buildPaginatedResult,
  PaginatedResult,
} from '../../common/dto/paginated-result';
import { stampLines } from '../../common/utils/line-order';
import { roundMoney } from '../../common/utils/area.util';
import { filterFrom, filterTo } from '../../common/utils/tr-day.util';
import { PlatesService } from '../materials/services/plates.service';
import { WarehousesService } from '../warehouses/warehouses.service';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { QueryPurchaseDto } from './dto/query-purchase.dto';
import { ShopContext } from '../../common/shop/shop-context';
import { FiscalService, dueDateOf } from '../fiscal/fiscal.service';
import { DOC_KINDS } from '../fiscal/doc-number';

@Injectable()
export class PurchasesService {
  private readonly defaultWarehouseCode: string;

  constructor(
    @InjectRepository(PurchaseOrder)
    private readonly ordersRepo: Repository<PurchaseOrder>,
    private readonly platesService: PlatesService,
    private readonly warehousesService: WarehousesService,
    private readonly dataSource: DataSource,
    private readonly fiscal: FiscalService,
    configService: ConfigService,
  ) {
    this.defaultWarehouseCode =
      configService.get<string>('business.defaultWarehouseCode') ?? 'MERKEZ';
  }

  /**
   * Satın alma kaydı oluşturur. TEK transaction içinde:
   *  1) sipariş + kalemler yazılır,
   *  2) her kalem ilgili plakanın stoğunu artırır.
   * Personel (purchasedById) token'dan gelir → kim aldığı garanti kayıtlıdır.
   */
  async create(
    dto: CreatePurchaseDto,
    purchasedById: string,
  ): Promise<PurchaseOrder> {
    return this.dataSource.transaction(async (manager) => {
      const warehouse = dto.warehouseId
        ? await this.warehousesService.findOne(dto.warehouseId)
        : await this.warehousesService.resolveDefault(
            this.defaultWarehouseCode,
            manager,
          );

      // TABAKA (AREA) alışında bir kayıt = bir fiziksel tabaka: "4 adet" alınan
      // tabaka 4 ayrı stok kaydı olur (kesimler kaydın en/boyunu düşürdüğü için
      // tek kayıtta adet tutulamaz). Seçilen kalem yalnız ne alındığını (tür,
      // marka, renk, kalınlık, ebat) söyler; tabakalar tam ebatlı açılır, alışta
      // parça ölçüsü yazıldıysa o ölçüde. Alış kaleminin plakası ilk yeni tabakadır.
      const movementIds: string[] = [];
      const purchased: { plateId: string; sheets: boolean }[] = [];
      const platesById = await this.platesService.findMany(dto.items.map((it) => it.plateId));
      for (const it of dto.items) {
        const plate = platesById.get(it.plateId)!;
        if (plate.measurementType !== MeasurementType.AREA) {
          purchased.push({ plateId: it.plateId, sheets: false });
          continue;
        }
        if (!Number.isInteger(it.quantity)) {
          throw new BadRequestException(
            `${plate.name}: tabaka alımında adet tam sayı olmalıdır (kesirli tabaka yok).`,
          );
        }
        const first = await this.platesService.create(
          {
            templateId: plate.templateId,
            brandId: plate.brandId ?? undefined,
            colorId: plate.colorId ?? undefined,
            sizeId: plate.sizeId ?? undefined,
            thicknessId: plate.thicknessId ?? undefined,
            variant: plate.variant ?? undefined,
            widthMm: it.widthMm,
            heightMm: it.heightMm,
            quantityInStock: it.quantity,
            warehouseId: warehouse.id,
            addedAt: dto.purchaseDate?.slice(0, 10),
            // Uyarı seviyesi yeni tabakalara geçer; yoksa eskisi bitince uyarı bir daha hiç çıkmazdı.
            reorderLevel: plate.reorderLevel ?? undefined,
          },
          manager,
          { type: 'purchase', refType: 'purchase', collectIds: movementIds },
        );
        purchased.push({ plateId: first.id, sheets: true });
      }

      const items: PurchaseOrderItem[] = dto.items.map((it, i) =>
        manager.create(PurchaseOrderItem, {
          plateId: purchased[i].plateId,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          lineTotal: roundMoney(it.quantity * it.unitPrice),
          widthMm: it.widthMm ?? null,
          heightMm: it.heightMm ?? null,
        }),
      );

      // KDV kapalıysa `vat` null: toplam eskisi gibi kalem toplamıdır (docs/MALI.md).
      const vat = await this.fiscal.computeVat(
        dto.vatMode,
        dto.items.map((it, i) => ({
          amount: Number(items[i].lineTotal),
          vatRate: it.vatRate,
          withholdingTenths: it.withholdingTenths,
        })),
        0,
        manager,
      );
      if (vat) {
        items.forEach((it, i) => {
          it.vatRate = vat.lines[i].vatRate;
          it.withholdingTenths = vat.lines[i].withholdingTenths;
          it.netAmount = vat.lines[i].net;
          it.vatAmount = vat.lines[i].vat;
        });
      }
      const totalAmount = vat
        ? vat.grandTotal
        : roundMoney(items.reduce((sum, it) => sum + Number(it.lineTotal), 0));
      const purchaseDate = dto.purchaseDate ? new Date(dto.purchaseDate) : ShopContext.now();
      const termDays = await this.fiscal.resolveTermDays(dto.paymentTermDays, undefined, manager);

      const order = manager.create(PurchaseOrder, {
        supplierId: dto.supplierId,
        vehicleId: dto.vehicleId,
        warehouseId: warehouse.id,
        purchasedById,
        purchaseDate,
        currency: dto.currency ?? 'TRY',
        note: dto.note,
        totalAmount,
        items: stampLines(items),
        vatMode: vat ? vat.mode : 'none',
        netTotal: vat ? vat.netTotal : 0,
        vatTotal: vat ? vat.vatTotal : 0,
        withholdingTotal: vat ? vat.withholdingTotal : 0,
        paymentTermDays: termDays,
        dueDate: dueDateOf(purchaseDate, termDays),
        docNo: await this.fiscal.nextDocNo(manager, DOC_KINDS.purchase, purchaseDate),
      });

      const saved = await manager.save(order);
      // Stoğa giriş (tabaka dışı kalemler) — seçilen depoya, işletme stoğu
      // olarak, aynı transaction'da. Tabakalar yukarıda kayıtla birlikte girdi.
      for (let i = 0; i < dto.items.length; i++) {
        if (purchased[i].sheets) continue;
        await this.platesService.adjustStock(
          dto.items[i].plateId,
          warehouse.id,
          dto.items[i].quantity,
          null,
          manager,
          false,
          { type: 'purchase', refType: 'purchase', collectIds: movementIds },
        );
      }
      // Bütün girişler yazıldıktan SONRA bağlanır; önce bağlanınca metre/adet girişleri belgesiz kalıyordu.
      await linkMovements(manager, movementIds, 'purchase', saved.id);

      return saved;
    });
  }

  async findAll(
    query: QueryPurchaseDto,
  ): Promise<PaginatedResult<PurchaseOrder>> {
    // Silinmiş alımlar listelenmez; ama tükenip stoktan düşen (soft-delete)
    // malzemenin ve kaldırılan tedarikçinin adı geçmiş alımda görünmeye devam
    // eder (aşağıda withDeleted) — yoksa kalem "—" olarak kalırdı.
    const where: FindOptionsWhere<PurchaseOrder> = { deletedAt: IsNull() };
    if (query.supplierId) {
      where.supplierId = query.supplierId;
    }
    // Bitiş günü dahildir; yalnız biri verildiyse o yandan süzülür.
    const from = query.from ? filterFrom(query.from) : null;
    const to = query.to ? filterTo(query.to) : null;
    if (from && to) where.purchaseDate = Between(from, to);
    else if (from) where.purchaseDate = MoreThanOrEqual(from);
    else if (to) where.purchaseDate = LessThanOrEqual(to);

    const [items, total] = await this.ordersRepo.findAndCount({
      where,
      // Aynı tarihli alımlar sayfalar arasında kaymasın: ikincil sıra kimlik.
      order: { purchaseDate: 'DESC', id: 'DESC' },
      skip: query.skip,
      take: query.limit,
      // Liste tedarikçi adını ve kalemleri (plaka adı + ölçü birimi) gösterir;
      // kullanıcı/araç/depo ve malzemenin marka/renk kataloğu yüklenmez (adı türünden üretilir).
      relations: { supplier: true, items: { plate: { template: { category: true, defaultSize: true } } } },
      loadEagerRelations: false,
      withDeleted: true,
    });
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(id: string): Promise<PurchaseOrder> {
    // Listedeki gibi: silinen malzemecinin, tükenen kalemin adı kayıtta görünmeye devam eder.
    const order = await this.ordersRepo.findOne({ where: { id, deletedAt: IsNull() }, withDeleted: true });
    if (!order) {
      throw new NotFoundException('Satın alma kaydı bulunamadı.');
    }
    return order;
  }
}
