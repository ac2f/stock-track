import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { shouldAutoOpenSetup } from './shop-setup.rule';
import { SETUP_STEPS, SetupStatus, SetupStep, ShopSetup } from './entities/shop-setup.entity';

/** Yeni sayılan işletme: bu kadar gün içinde açılmış ve henüz stok kalemi/müşterisi yok. */
export const NEW_SHOP_DAYS = 30;

export interface SetupView {
  status: SetupStatus;
  /** Sihirbaz girişten sonra kendiliğinden açılmalı mı (yönetici + hesap 14 günden yeni + bekliyor + "bir daha gösterme" yok). */
  suggested: boolean;
  /** "Bir daha gösterme" seçildi mi. */
  neverShow: boolean;
  /** İşletme hesabının açılış zamanı (arayüz kuralı ve gösterim için). */
  shopCreatedAt: string | null;
  steps: { key: SetupStep; done: boolean; skipped: boolean }[];
  counts: { plates: number; customers: number };
}

/**
 * İlk kurulum sihirbazının ilerlemesi (sunucuda; başka cihazdan devam edilir).
 * Kaydı olmayan işletme: yeni açılmışsa ve boşsa "bekliyor", aksi halde (eski/dolu işletme) "tamamlandı" sayılır;
 * böylece var olan işletmelere sihirbaz zorla gösterilmez. Ayarlardan her zaman yeniden açılabilir.
 */
@Injectable()
export class ShopSetupService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private async counts(shopId: string): Promise<{ plates: number; customers: number }> {
    // Ham SQL dükkân süzgecinden geçmez: dükkân koşulu elle.
    const [row] = await this.dataSource.query(
      `SELECT (SELECT count(*)::int FROM material_plates WHERE shop_id = $1 AND deleted_at IS NULL) AS plates,
              (SELECT count(*)::int FROM customers WHERE shop_id = $1 AND deleted_at IS NULL) AS customers`,
      [shopId],
    );
    return { plates: row.plates, customers: row.customers };
  }

  async get(isAdmin = false): Promise<SetupView> {
    const shopId = ShopContext.requireShopId();
    const [row, counts] = await Promise.all([
      this.dataSource.manager.findOne(ShopSetup, { where: {} }),
      this.counts(shopId),
    ]);
    const [shop] = await this.dataSource.query(`SELECT created_at FROM shops WHERE id = $1`, [shopId]);
    const createdAt: Date | null = shop ? new Date(shop.created_at) : null;
    let status: SetupStatus;
    if (row) status = row.status;
    else {
      const ageDays = createdAt ? (Date.now() - createdAt.getTime()) / 86_400_000 : Infinity;
      status = ageDays <= NEW_SHOP_DAYS && counts.plates === 0 && counts.customers === 0 ? 'pending' : 'completed';
    }
    const neverShow = row?.neverShow ?? false;
    const done = new Set(row?.doneSteps ?? []);
    const skipped = new Set(row?.skippedSteps ?? []);
    return {
      status,
      suggested: shouldAutoOpenSetup({ isAdmin, shopCreatedAt: createdAt, status, neverShow }),
      neverShow,
      shopCreatedAt: createdAt ? createdAt.toISOString() : null,
      steps: SETUP_STEPS.map((key) => ({ key, done: done.has(key), skipped: skipped.has(key) })),
      counts,
    };
  }

  private async upsert(mutate: (s: ShopSetup) => void, isAdmin = true): Promise<SetupView> {
    await this.dataSource.transaction(async (m) => {
      // Aynı işletmede eşzamanlı iki ilk yazma tek satır açsın.
      await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`shop_setup:${ShopContext.requireShopId()}`]);
      const row =
        (await m.findOne(ShopSetup, { where: {} })) ??
        m.create(ShopSetup, { status: 'pending', doneSteps: [], skippedSteps: [], neverShow: false });
      mutate(row);
      await m.save(row);
    });
    return this.get(isAdmin);
  }

  /** Bir adımı tamamlandı ya da atlandı işaretler. */
  step(step: string, action: 'done' | 'skip', isAdmin: boolean): Promise<SetupView> {
    this.assertAdmin(isAdmin);
    if (!(SETUP_STEPS as readonly string[]).includes(step)) throw new BadRequestException('Bilinmeyen kurulum adımı.');
    const key = step as SetupStep;
    return this.upsert((s) => {
      const drop = (list: SetupStep[]) => list.filter((x) => x !== key);
      if (action === 'done') {
        s.doneSteps = [...drop(s.doneSteps), key];
        s.skippedSteps = drop(s.skippedSteps);
      } else {
        s.skippedSteps = [...drop(s.skippedSteps), key];
        s.doneSteps = drop(s.doneSteps);
      }
    });
  }

  finish(isAdmin: boolean, never = false): Promise<SetupView> {
    this.assertAdmin(isAdmin);
    return this.upsert((s) => {
      s.status = 'completed';
      s.finishedAt = ShopContext.now();
      if (never) s.neverShow = true;
    });
  }

  /**
   * "Şimdilik kapat": sihirbaz bir daha kendiliğinden açılmaz; ayarlardan yeniden açılır. `never` ("Bir daha gösterme")
   * bayrağı sunucuda tutulur: başka cihazdan girişte de açılmaz.
   */
  dismiss(isAdmin: boolean, never = false): Promise<SetupView> {
    this.assertAdmin(isAdmin);
    return this.upsert((s) => {
      s.status = 'dismissed';
      if (never) s.neverShow = true;
    });
  }

  reopen(isAdmin: boolean): Promise<SetupView> {
    this.assertAdmin(isAdmin);
    return this.upsert((s) => {
      s.status = 'pending';
      s.doneSteps = [];
      s.skippedSteps = [];
      s.finishedAt = null;
      s.neverShow = false;
    });
  }

  private assertAdmin(isAdmin: boolean): void {
    if (!isAdmin) throw new ForbiddenException('Kurulum sihirbazını yalnızca işletme yöneticisi yönetir.');
  }
}
