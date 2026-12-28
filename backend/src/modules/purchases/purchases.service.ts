import { stockTransaction } from '../../common/shop/stock-transaction';
import { linkMovements } from '../stock/stock-ledger';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, EntityManager, FindOptionsWhere, IsNull, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import {
  buildPaginatedResult,
  PaginatedResult,
} from '../../common/dto/paginated-result';
import { stampLines } from '../../common/utils/line-order';
import { roundMoney } from '../../common/utils/area.util';
import { filterFrom, filterTo, trDay } from '../../common/utils/tr-day.util';
import { PlatesService } from '../materials/services/plates.service';
import { WarehousesService } from '../warehouses/warehouses.service';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { QueryPurchaseDto } from './dto/query-purchase.dto';
import { UpdatePurchaseDto, UpdatePurchaseItemDto } from './dto/update-purchase.dto';
import { ShopContext } from '../../common/shop/shop-context';
import { applyPurchaseTotals, lineUnitPrice } from './purchase-totals';
import { assertNotTransfer, PurchaseUndoService } from './purchase-undo.service';
import { AuditService } from '../audit/audit.service';
import { SupplierMaterialPrice } from '../materials/entities/supplier-material-price.entity';
import { reopenUnsettled, requireSupplier } from '../suppliers/supplier-accounts.service';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { FiscalService, dueDateOf } from '../fiscal/fiscal.service';
import { DOC_KINDS } from '../fiscal/doc-number';

/** Alım kaydedilirken fiyat listesine işlenen fiyat, kayıttan hemen sonra yazılır. */
const LIST_PRICE_WINDOW_MS = 5 * 60_000;

const money = (v: unknown) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 6 });

/** `withDeleted` tükenmiş malzemenin adı içindir; geri alınmış (silinmiş) alış kalemi gösterilmez. */
function withoutRemovedItems(order: PurchaseOrder): PurchaseOrder {
  if (order.items) order.items = order.items.filter((i) => !i.deletedAt);
  return order;
}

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
    private readonly audit: AuditService,
    private readonly undoService: PurchaseUndoService,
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
    return stockTransaction(this.dataSource, async (manager) => {
      await requireSupplier(manager, dto.supplierId);
      const warehouse = dto.warehouseId
        ? await this.warehousesService.findOne(dto.warehouseId, manager)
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
      // Borç yazılan alımda vade yazılmadıysa vadesizdir; müşteriler için ayarlanan ödeme koşulu tedarikçiye uygulanmaz.
      const termDays = dto.onCredit
        ? dto.paymentTermDays ?? null
        : await this.fiscal.resolveTermDays(dto.paymentTermDays, undefined, manager);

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
        onCredit: !!dto.onCredit,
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

  /**
   * Kayıtlı alımı düzeltir: miktar, fiyat, tedarikçi, tarih, not. Stok yalnız miktar farkı kadar değişir; maliyet ve kâr alıştan okunduğu
   * için kendiliğinden yeni fiyata döner. Eski ve yeni değerler hareket geçmişine yazılır.
   */
  async update(id: string, dto: UpdatePurchaseDto): Promise<PurchaseOrder> {
    const changes = await stockTransaction(this.dataSource, (manager) => this.applyUpdate(manager, id, dto));
    if (changes.length) {
      await this.audit.record({
        action: 'update',
        entity: 'purchases',
        entityId: id,
        summary: `Alım düzeltildi · ${changes.join(' · ')}`.slice(0, 480),
        changes: { degisenler: changes },
      });
    }
    return this.findOne(id);
  }

  private async applyUpdate(manager: EntityManager, id: string, dto: UpdatePurchaseDto): Promise<string[]> {
    // İlişkiler yüklenmez: yüklenmiş tedarikçi nesnesi, değişen kimliği kayıtta ezerdi.
    const order = await manager.findOne(PurchaseOrder, {
      where: { id },
      loadEagerRelations: false,
      lock: { mode: 'pessimistic_write' },
    });
    if (!order) throw new NotFoundException('Satın alma kaydı bulunamadı.');
    await assertNotTransfer(manager, id);

    const changes: string[] = [];
    const oldSupplierId = order.supplierId;
    if (dto.supplierId && dto.supplierId !== order.supplierId) {
      const next = await manager.findOne(Supplier, { where: { id: dto.supplierId } });
      if (!next) throw new BadRequestException('Tedarikçi bulunamadı.');
      const prev = await manager.findOne(Supplier, { where: { id: order.supplierId }, withDeleted: true });
      changes.push(`tedarikçi: ${prev?.name ?? '—'} → ${next.name}`);
      order.supplierId = next.id;
    }
    if (dto.purchaseDate) {
      const next = new Date(dto.purchaseDate);
      if (trDay(next) !== trDay(order.purchaseDate)) {
        changes.push(`tarih: ${trDay(order.purchaseDate)} → ${trDay(next)}`);
        order.purchaseDate = next;
        order.dueDate = dueDateOf(next, order.paymentTermDays);
      }
    }
    if (dto.onCredit !== undefined && dto.onCredit !== order.onCredit) {
      changes.push(dto.onCredit ? 'ödeme: peşin → borç' : 'ödeme: borç → peşin');
      order.onCredit = dto.onCredit;
      // Peşin alımda duran vade işletmenin müşteri ayarından gelir; kimse yazmadıysa borcun vadesi olmaz.
      if (dto.onCredit && dto.paymentTermDays === undefined) {
        order.paymentTermDays = null;
        order.dueDate = null;
      }
    }
    if (dto.paymentTermDays !== undefined && dto.paymentTermDays !== (order.paymentTermDays ?? 0)) {
      changes.push(`vade: ${order.paymentTermDays ?? 0} → ${dto.paymentTermDays} gün`);
      order.paymentTermDays = dto.paymentTermDays || null;
      order.dueDate = dueDateOf(order.purchaseDate, order.paymentTermDays);
    }
    if (dto.note !== undefined) {
      const note = dto.note.trim() || null;
      if (note !== (order.note || null)) {
        changes.push(`not: ${order.note || '—'} → ${note ?? '—'}`);
        order.note = note as string; // boş not NULL yazılır (undefined kaydedilmez)
      }
    }
    if (dto.items?.length) changes.push(...(await this.applyItems(manager, order, oldSupplierId, dto.items)));
    if (changes.length) {
      await manager.save(order);
      const back = await reopenUnsettled(manager, [oldSupplierId, order.supplierId]);
      changes.push(...back.map((name) => `hesabı yeniden açıldı, ${name} listeye geri geldi`));
    }
    return changes;
  }

  private async applyItems(
    manager: EntityManager,
    order: PurchaseOrder,
    listSupplierId: string,
    edits: UpdatePurchaseItemDto[],
  ): Promise<string[]> {
    // Kalemler ve stoktaki durumları kilitlenerek okunur (tükenmiş malzemenin adı da gelir).
    const lines = await this.undoService.inspect(manager, order, true);
    const changes: string[] = [];
    const changed: { item: PurchaseOrderItem; old: number }[] = [];
    for (const p of edits) {
      const line = lines.find((l) => l.itemId === p.id);
      if (!line) throw new BadRequestException('Kalem bu alımda bulunamadı; sayfayı yenileyip tekrar deneyin.');
      const { item } = line;
      let price = lineUnitPrice(item); // miktar değişmeden önce okunur
      if (p.quantity !== undefined && p.quantity !== line.quantity) {
        await this.undoService.changeQuantity(manager, order, line, p.quantity);
        changes.push(`${line.name} miktarı: ${line.quantity} → ${p.quantity}`);
      }
      if (p.unitPrice !== undefined && p.unitPrice !== price) {
        const old = Number(item.unitPrice);
        changes.push(`${line.name} fiyatı: ${money(price)} → ${money(p.unitPrice)} ${order.currency}`);
        price = p.unitPrice;
        item.unitPrice = price;
        changed.push({ item, old });
      }
      item.lineTotal = roundMoney(Number(item.quantity) * price);
    }
    if (!changes.length) return [];
    const left = lines.map((l) => l.item).filter((i) => Number(i.quantity) > 0);
    if (!left.length) {
      throw new BadRequestException('Alımda hiç mal kalmıyor; bunun yerine "Geri al" kullanın.');
    }
    for (const l of lines) {
      if (Number(l.item.quantity) > 0) continue;
      l.item.quantity = l.quantity; // çıkarılan kalem eski haliyle silinir
      await manager.softRemove(PurchaseOrderItem, l.item);
    }

    applyPurchaseTotals(order, left);
    await manager.save(left);
    await this.fixListPrices(manager, order, listSupplierId, changed);
    return changes;
  }

  /**
   * Alım kaydedilirken tedarikçi fiyat listesine işlenen yanlış fiyat da düzelir. Yalnız o alımla birlikte
   * yazılmış ve hâlâ eski (yanlış) tutarda duran satır; sonradan girilen liste fiyatına dokunulmaz.
   */
  private async fixListPrices(
    manager: EntityManager,
    order: PurchaseOrder,
    supplierId: string,
    changed: { item: PurchaseOrderItem; old: number }[],
  ): Promise<void> {
    const rows = await manager.find(SupplierMaterialPrice, {
      where: { supplierId, deletedAt: IsNull() },
      relations: { plate: true },
      withDeleted: true,
    });
    const from = new Date(order.createdAt).getTime();
    for (const { item, old } of changed) {
      if (!(Number(item.unitPrice) > 0)) continue;
      const hits = rows.filter((r) => {
        const at = new Date(r.priceUpdatedAt).getTime();
        return (
          Number(r.price) === old &&
          r.currency === order.currency &&
          !!r.plate?.templateId &&
          r.plate.templateId === item.plate?.templateId &&
          at >= from &&
          at <= from + LIST_PRICE_WINDOW_MS
        );
      });
      for (const r of hits) r.price = Number(item.unitPrice);
      if (hits.length) await manager.save(hits);
    }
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
    return buildPaginatedResult(items.map(withoutRemovedItems), total, query.page, query.limit);
  }

  async findOne(id: string): Promise<PurchaseOrder> {
    // Listedeki gibi: silinen malzemecinin, tükenen kalemin adı kayıtta görünmeye devam eder.
    const order = await this.ordersRepo.findOne({ where: { id, deletedAt: IsNull() }, withDeleted: true });
    if (!order) {
      throw new NotFoundException('Satın alma kaydı bulunamadı.');
    }
    return withoutRemovedItems(order);
  }
}
