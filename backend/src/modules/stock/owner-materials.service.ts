import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { ShopContext } from '../../common/shop/shop-context';
import { Customer } from '../customers/entities/customer.entity';
import { MaterialPlate } from '../materials/entities/material-plate.entity';
import { JOB_NAME_COLS, withJobNames } from '../materials/line-name.loader';
import { cutsToHolder, ownerMaterials, OwnerEntry, OwnerStock } from './owner-materials';
import { MOVEMENT_LABELS, stockUnitOf } from './stock-ledger.service';

export interface OwnerMaterialsView {
  remaining: OwnerStock[];
  entries: (OwnerEntry & {
    label: string;
    /** İşin adı ve teklifi; satışta alıcı. Malın sahibinden başkasına yapılan işte `forCustomer` dolar. */
    jobName: string | null;
    quoteNo: string | null;
    forCustomer: string | null;
  })[];
}

interface UseRow extends Record<string, unknown> {
  ref_id: string;
  plate_id: string;
  at: Date;
  w: string | null;
  h: string | null;
}

/** Müşterinin sizdeki malzemesi: kalan mal ve hareketleri. Tutar içermez. */
@Injectable()
export class OwnerMaterialsService {
  constructor(private readonly dataSource: DataSource) {}

  async forCustomer(customerId: string): Promise<OwnerMaterialsView> {
    const shopId = ShopContext.requireShopId();
    const em = this.dataSource.manager;
    if (!(await em.findOne(Customer, { where: { id: customerId }, select: { id: true } }))) {
      throw new NotFoundException('Müşteri bulunamadı.');
    }
    // Ham SQL dükkân süzgecinden geçmez: dükkân koşulu elle yazılır.
    const ids: string[] = (
      await em.query(
        `SELECT plate_id FROM stock_movements WHERE shop_id = $1 AND owner_customer_id = $2 AND deleted_at IS NULL
         UNION
         SELECT plate_id FROM stock_levels WHERE shop_id = $1 AND owner_customer_id = $2 AND quantity <> 0 AND deleted_at IS NULL`,
        [shopId, customerId],
      )
    ).map((r: { plate_id: string }) => r.plate_id);
    if (!ids.length) return { remaining: [], entries: [] };

    const [plates, levels, moves, jobs, sales] = await Promise.all([
      em.find(MaterialPlate, { where: { id: In(ids) }, withDeleted: true }),
      em.query(
        `SELECT plate_id, COALESCE(SUM(quantity) FILTER (WHERE owner_customer_id = $3 AND deleted_at IS NULL), 0) AS qty,
                bool_and(owner_customer_id IS NOT DISTINCT FROM $3::uuid) AS sole
           FROM stock_levels WHERE shop_id = $1 AND plate_id = ANY($2) GROUP BY plate_id`,
        [shopId, ids, customerId],
      ) as Promise<{ plate_id: string; qty: string; sole: boolean }[]>,
      em.query(
        `SELECT plate_id, created_at, owner_customer_id = $3 AS mine, type, quantity, ref_type, ref_id
           FROM stock_movements WHERE shop_id = $1 AND plate_id = ANY($2) AND deleted_at IS NULL ORDER BY created_at, id`,
        [shopId, ids, customerId],
      ) as Promise<{ plate_id: string; created_at: Date; mine: boolean | null; type: string; quantity: string; ref_type: string | null; ref_id: string | null }[]>,
      em.query(
        `SELECT j.id AS ref_id, j.plate_id, COALESCE(j.completed_at, j.processed_at) AS at, j.consumed_width_mm AS w,
                j.consumed_height_mm AS h, q.quote_no, c.id AS customer_id, c.name AS customer_name, ${JOB_NAME_COLS}
           FROM processing_jobs j
           LEFT JOIN quotes q ON q.id = j.quote_id
           LEFT JOIN customers c ON c.id = j.customer_id
          WHERE j.shop_id = $1 AND j.deleted_at IS NULL
            AND (j.plate_id = ANY($2) OR j.id IN (SELECT m.ref_id FROM stock_movements m
                  WHERE m.shop_id = $1 AND m.plate_id = ANY($2) AND m.ref_type = 'processing_job'))`,
        [shopId, ids],
      ).then((r: UseRow[]) => withJobNames(em, r)),
      em.query(
        `SELECT s.id AS ref_id, i.plate_id, s.created_at AS at, i.consumed_width_mm AS w, i.consumed_height_mm AS h,
                c.id AS customer_id, c.name AS customer_name
           FROM sale_items i JOIN sales s ON s.id = i.sale_id AND s.deleted_at IS NULL
           LEFT JOIN customers c ON c.id = s.buyer_customer_id
          WHERE i.shop_id = $1 AND i.plate_id = ANY($2) AND i.deleted_at IS NULL`,
        [shopId, ids],
      ) as Promise<UseRow[]>,
    ]);

    const levelOf = new Map(levels.map((l) => [l.plate_id, l]));
    const uses = [...jobs.map((r) => ({ r, refType: 'processing_job' })), ...sales.map((r) => ({ r, refType: 'sale' }))];
    const { remaining, entries } = ownerMaterials(
      plates.map((p) => ({
        id: p.id,
        name: p.kindName(),
        isSheet: p.measurementType === MeasurementType.AREA,
        unit: stockUnitOf(p) ?? '',
        widthMm: Number(p.widthMm) || 0,
        heightMm: Number(p.heightMm) || 0,
        quantity: Number(levelOf.get(p.id)?.qty) || 0,
        addedAt: p.addedAt ?? null,
        deletedAt: p.deletedAt ?? null,
        soleOwner: levelOf.get(p.id)?.sole ?? false,
      })),
      cutsToHolder(moves.map((m) => ({
        plateId: m.plate_id,
        at: m.created_at,
        mine: !!m.mine,
        type: m.type,
        quantity: Number(m.quantity),
        refType: m.ref_type,
        refId: m.ref_id,
      }))),
      uses
        .filter(({ r }) => Number(r.w) || Number(r.h))
        .map(({ r, refType }) => ({ plateId: r.plate_id, refType, refId: r.ref_id, at: r.at, widthMm: Number(r.w) || 0, heightMm: Number(r.h) || 0 })),
    );

    const refOf = new Map(uses.map(({ r, refType }) => [`${refType}:${r.ref_id}`, r]));
    return {
      remaining,
      entries: entries.map((e) => {
        const ref = refOf.get(`${e.refType}:${e.refId}`);
        return {
          ...e,
          label: entryLabel(e),
          jobName: (ref?.job_name as string) ?? null,
          quoteNo: (ref?.quote_no as string) ?? null,
          forCustomer: ref?.customer_id && ref.customer_id !== customerId ? String(ref.customer_name ?? '') : null,
        };
      }),
    };
  }
}

/**
 * Malın sahibine gösterilecek hâli (belge ve müşteri paneli): malı başka müşterinin işinde kullanıldıysa ya da ona
 * satıldıysa o kişinin adı, işinin adı ve teklif numarası gitmez.
 */
export function forOwnerEyes(view: OwnerMaterialsView): OwnerMaterialsView {
  return {
    remaining: view.remaining,
    entries: view.entries.map((e) => ({
      ...e,
      refId: null,
      forCustomer: null,
      ...(e.forCustomer !== null && { jobName: null, quoteNo: null }),
    })),
  };
}

/** Müşterinin gözünden hareketin adı. */
function entryLabel(e: OwnerEntry): string {
  if (e.type === 'initial') return e.refType === 'processing_job' ? 'İşten kalan parça' : 'Geldi';
  if (e.type === 'ownership') return e.quantity > 0 ? 'Sahipliği geçti' : 'Sahipliği devredildi';
  if (e.type === 'processing') return 'İşte kullanıldı';
  if (e.type === 'sale') return 'Satıldı';
  if (e.type === 'depletion') return 'Stoktan çıkarıldı';
  return MOVEMENT_LABELS[e.type] ?? e.type;
}
