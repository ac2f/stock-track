import { ConflictException, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { writeChanged } from '../../common/utils/update-columns.util';
import type { SyncConfig } from '../../config/configuration';
import { CreateOwnerDto, UpdateOwnerDto } from './dto/owner.dto';
import { BusinessOwner } from './entities/business-owner.entity';

export interface OwnerRow {
  id: string;
  kind: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  status: string;
  note: string | null;
  userId: string | null;
  /** Giriş hesabının e-postası. */
  loginEmail: string | null;
  createdAt: string;
  shops: { id: string; name: string; status: string; isActive: boolean }[];
}

/** Sahibi olmayan ana işletme ve sahip adayları (taslak türetme girdisi). */
export interface OrphanShop {
  id: string;
  email: string | null;
  isFirst: boolean;
  /** İşletmenin ilk yöneticisi (sistem sahibi değil). */
  admin: { id: string; email: string } | null;
}

/**
 * Sahibi yazılmamış bir işletmenin sahibi hangi hesap? Kendi kaydını yaptıran (işletme e-postası yöneticininki) o yöneticinindir;
 * sistemin ilk işletmesi ve yöneticisi olmayanlar sistem sahibinindir; diğerleri ilk yöneticinin.
 */
export function draftHolder(shop: OrphanShop, platformUserId: string | null): string | null {
  if (!shop.admin) return platformUserId;
  const registered = !!shop.email && shop.email.trim().toLowerCase() === shop.admin.email.trim().toLowerCase();
  if (shop.isFirst && !registered) return platformUserId;
  return shop.admin.id;
}

/** İşletme sahipleri: kayıt, taslak türetme, düzeltme ve birleştirme. */
@Injectable()
export class OwnersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(OwnersService.name);
  private readonly replica: boolean;

  constructor(
    @InjectRepository(BusinessOwner) private readonly owners: Repository<BusinessOwner>,
    @InjectDataSource() private readonly dataSource: DataSource,
    config: ConfigService,
  ) {
    this.replica = config.get<SyncConfig>('sync')?.role === 'replica';
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.replica) return;
    try {
      const n = await this.deriveDrafts();
      if (n) this.logger.log(`${n} işletmeye sahip kaydı türetildi.`);
    } catch (err) {
      this.logger.warn(`Sahip kayıtları türetilemedi: ${(err as Error).message}`);
    }
  }

  /** Sahibi yazılmamış işletmelere taslak sahip bağlar; işletmenin başka hiçbir alanı değişmez. Yinelenebilir. */
  async deriveDrafts(): Promise<number> {
    return this.dataSource.transaction(async (m) => {
      await m.query(`SELECT pg_advisory_xact_lock(hashtext('stocktrack.owners.derive'))`);
      const shops: { id: string; email: string | null; is_first: boolean; admin_id: string | null; admin_email: string | null }[] = await m.query(
        `SELECT s.id, s.email, s.id = (SELECT f.id FROM shops f ORDER BY f.created_at, f.id LIMIT 1) AS is_first,
                a.id AS admin_id, a.email AS admin_email
           FROM shops s
           LEFT JOIN LATERAL (
             SELECT u.id, u.email FROM shop_members m JOIN users u ON u.id = m.user_id
              WHERE m.shop_id = s.id AND m.is_admin AND u.deleted_at IS NULL AND u.role <> 'owner'
              ORDER BY m.created_at, m.id LIMIT 1) a ON true
          WHERE s.owner_id IS NULL AND s.parent_shop_id IS NULL AND s.deleted_at IS NULL
          ORDER BY s.created_at`,
      );
      if (!shops.length) return 0;
      const [platform]: { id: string }[] = await m.query(
        `SELECT id FROM users WHERE role = 'owner' AND deleted_at IS NULL ORDER BY created_at LIMIT 1`,
      );
      let done = 0;
      for (const s of shops) {
        const userId = draftHolder(
          { id: s.id, email: s.email, isFirst: s.is_first, admin: s.admin_id ? { id: s.admin_id, email: s.admin_email ?? '' } : null },
          platform?.id ?? null,
        );
        if (!userId) continue;
        const owner = await this.forUser(m, userId, userId === platform?.id ? 'approved' : 'draft');
        await this.assignIn(m, s.id, owner.id);
        done++;
      }
      return done;
    });
  }

  /** Hesabın sahip kaydı; yoksa hesabın adı, telefonu ve e-postasıyla açılır. */
  async forUser(m: EntityManager, userId: string, status: BusinessOwner['status']): Promise<BusinessOwner> {
    const repo = m.getRepository(BusinessOwner);
    const found = await repo.findOne({ where: { userId }, order: { createdAt: 'ASC' } });
    if (found) return found;
    const [u]: { full_name: string; email: string; phone: string | null }[] = await m.query(
      `SELECT full_name, email, phone FROM users WHERE id = $1`,
      [userId],
    );
    if (!u) throw new NotFoundException('Kullanıcı bulunamadı.');
    return repo.save(repo.create({ kind: 'person', name: u.full_name, phone: u.phone, email: u.email, userId, status }));
  }

  /** İşletmeyi (ve şubelerini) sahibe bağlar. */
  private async assignIn(m: EntityManager, shopId: string, ownerId: string): Promise<void> {
    await m.query(`UPDATE shops SET owner_id = $2, updated_at = now() WHERE id = $1 OR parent_shop_id = $1`, [shopId, ownerId]);
  }

  async assign(shopId: string, ownerId: string): Promise<OwnerRow> {
    await this.require(ownerId);
    const [shop]: { root: string }[] = await this.dataSource.query(
      `SELECT COALESCE(parent_shop_id, id) AS root FROM shops WHERE id = $1 AND deleted_at IS NULL`,
      [shopId],
    );
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    await this.dataSource.transaction((m) => this.assignIn(m, shop.root, ownerId));
    return this.get(ownerId);
  }

  async list(): Promise<OwnerRow[]> {
    await this.deriveDrafts();
    return this.rows();
  }

  async get(id: string): Promise<OwnerRow> {
    const [row] = await this.rows(id);
    if (!row) throw new NotFoundException('Sahip bulunamadı.');
    return row;
  }

  private async rows(id?: string): Promise<OwnerRow[]> {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT o.*, u.email AS login_email,
              COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'status', s.status, 'isActive', s.is_active)
                                         ORDER BY s.created_at)
                          FROM shops s WHERE s.owner_id = o.id AND s.parent_shop_id IS NULL AND s.deleted_at IS NULL), '[]'::jsonb) AS shops
         FROM business_owners o LEFT JOIN users u ON u.id = o.user_id AND u.deleted_at IS NULL
        WHERE o.deleted_at IS NULL ${id ? 'AND o.id = $1' : ''}
        ORDER BY (o.status = 'pending') DESC, (o.status = 'draft') DESC, lower(o.name)`,
      id ? [id] : [],
    );
    return rows.map((r) => ({
      id: String(r.id),
      kind: String(r.kind),
      name: String(r.name),
      contactPerson: (r.contact_person as string) ?? null,
      phone: (r.phone as string) ?? null,
      email: (r.email as string) ?? null,
      status: String(r.status),
      note: (r.note as string) ?? null,
      userId: (r.user_id as string) ?? null,
      loginEmail: (r.login_email as string) ?? null,
      createdAt: new Date(r.created_at as string).toISOString(),
      shops: r.shops as OwnerRow['shops'],
    }));
  }

  async create(dto: CreateOwnerDto): Promise<OwnerRow> {
    const saved = await this.owners.save(this.owners.create({ ...dto, status: dto.status ?? 'approved' }));
    return this.get(saved.id);
  }

  async update(id: string, dto: UpdateOwnerDto): Promise<OwnerRow> {
    const row = await this.require(id);
    const before = { ...row };
    for (const k of ['kind', 'name', 'contactPerson', 'phone', 'email', 'status', 'note'] as const) {
      if (dto[k] !== undefined) (row as unknown as Record<string, unknown>)[k] = dto[k];
    }
    await writeChanged(this.owners, before, row);
    return this.get(id);
  }

  /** Aynı kişinin iki kaydı: işletmeleri tek kayda toplar, boş kalanı kaldırır. */
  async merge(fromId: string, intoId: string): Promise<OwnerRow> {
    if (fromId === intoId) throw new ConflictException('Aynı kaydı kendisiyle birleştiremezsiniz.');
    const from = await this.require(fromId);
    const into = await this.require(intoId);
    if (from.userId && into.userId && from.userId !== into.userId) {
      throw new ConflictException('İki kaydın da ayrı giriş hesabı var. İşletmeyi tek tek diğer sahibe geçirin.');
    }
    await this.dataSource.transaction(async (m) => {
      await m.query(`UPDATE shops SET owner_id = $2, updated_at = now() WHERE owner_id = $1`, [fromId, intoId]);
      await m.query(
        `UPDATE business_owners SET user_id = COALESCE(user_id, $2), phone = COALESCE(phone, $3), email = COALESCE(email, $4), updated_at = now() WHERE id = $1`,
        [intoId, from.userId ?? null, from.phone ?? null, from.email ?? null],
      );
      await m.query(`UPDATE business_owners SET deleted_at = now() WHERE id = $1`, [fromId]);
    });
    return this.get(intoId);
  }

  /** İşletmesi kalmamış sahip kaydını kaldırır. */
  async remove(id: string): Promise<void> {
    const row = await this.get(id);
    if (row.shops.length) throw new ConflictException('Bu sahibin işletmesi var. Önce işletmeyi başka sahibe geçirin ya da silin.');
    await this.owners.softDelete(id);
  }

  private async require(id: string): Promise<BusinessOwner> {
    const row = await this.owners.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Sahip bulunamadı.');
    return row;
  }
}
