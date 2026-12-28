import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { rewriteArchives } from './audit-archive';
import { AUDIT_MAINTENANCE_SETTING } from './audit-immutability';
import { ShopContext } from '../../common/shop/shop-context';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { AuditRequest } from './audit-request';
import { AuditLog } from './audit-log.entity';
import { sanitizeChanges } from './audit.sanitize';

/** Kritik işlemin denetim kaydı girdisi. Kullanıcı, IP ve zaman istekten kendiliğinden gelir. */
export interface AuditInput {
  /** create | update | delete | login | login.failed | anonymize | export | accept ... */
  action: string;
  /** Tablo/varlık adı (customers, payments ...). */
  entity: string;
  entityId?: string | null;
  /** Verilmezse istek bağlamındaki dükkân. */
  shopId?: string | null;
  summary?: string | null;
  /** Önce/sonra ya da girdi özeti; hassas alanlar temizlenir. */
  changes?: unknown;
  /** Oturumsuz akışlarda (giriş) kullanıcıyı çağıran verir. */
  actor?: { userId?: string | null; name?: string | null; role?: string };
  /** Genel (otomatik) kayıt için: yöntem, yol, durum. */
  http?: { method?: string; path?: string; status?: number };
  /** Bu çağrı, genel kaydın yerine geçen ayrıntılı kayıt mı (varsayılan evet). */
  explicit?: boolean;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>,
    private readonly ds: DataSource,
  ) {}

  /**
   * KVKK: bir kaydın (ör. anonimleştirilen müşteri) denetim izindeki kişisel veriyi karartır.
   * Kayıt ve "kim/ne zaman/ne yaptı" kalır; yalnız içerik (`changes`, `summary`) temizlenir.
   * Tek izinli güncelleme yoludur (bakım bayrağı, kendi transaction'ında).
   */
  async redactEntity(entity: string, entityId: string, shopId: string | null): Promise<void> {
    try {
      await this.ds.transaction(async (m) => {
        await m.query(`SELECT set_config('${AUDIT_MAINTENANCE_SETTING}', 'on', true)`);
        await m.query(
          `UPDATE audit_logs SET changes = NULL, summary = '[kişisel veri silindi]'
            WHERE entity = $1 AND entity_id = $2 AND shop_id IS NOT DISTINCT FROM $3::uuid
              AND (changes IS NOT NULL OR summary IS NOT NULL)`,
          [entity, entityId, shopId],
        );
        // Arşive taşınmış eski kayıtlar da aynı kuralla karartılır (canlı tablodan SONRA: bkz. rewriteArchives).
        const visits = new Set<string>();
        if (entity === 'customers') {
          const rows: { id: string }[] = await m.query(
            `SELECT a.id::text AS id FROM field_appointments a
              WHERE a.job_id IN (SELECT id FROM processing_jobs WHERE customer_id = $1::uuid)
                 OR a.quote_id IN (SELECT id FROM quotes WHERE buyer_customer_id = $1::uuid)`,
            [entityId],
          );
          for (const r of rows) visits.add(r.id);
          // Carinin randevularının denetim izinde adres durur.
          await m.query(
            `UPDATE audit_logs SET changes = changes - 'address'
              WHERE entity = 'field_appointments' AND shop_id IS NOT DISTINCT FROM $2::uuid
                AND jsonb_typeof(changes) = 'object' AND changes ? 'address'
                AND entity_id = ANY($1::text[])`,
            [[...visits], shopId],
          );
        }
        await rewriteArchives(m, shopId, [entityId, ...visits], (r) => {
          if (r.entity === entity && r.entity_id === entityId && (r.changes != null || r.summary != null)) {
            return { ...r, changes: null, summary: '[kişisel veri silindi]' };
          }
          const c = r.changes;
          if (r.entity === 'field_appointments' && visits.has(r.entity_id ?? '') && c && typeof c === 'object' && 'address' in c) {
            return { ...r, changes: Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'address')) };
          }
          return null;
        });
      });
    } catch (err) {
      this.logger.error(`Denetim izi karartılamadı (${entity}/${entityId}): ${(err as Error).message}`);
    }
  }

  /**
   * Denetim kaydı yazar. ASLA fırlatmaz: kayıt yazılamazsa asıl işlem bozulmaz
   * (hata günlüğe düşer). Beklenmesi gerekmez ama beklenirse de güvenlidir.
   */
  async record(input: AuditInput): Promise<void> {
    try {
      const store = AuditRequest.current();
      if (store && input.explicit !== false) store.explicit = true;
      const req = store?.req as
        | (NonNullable<typeof store>['req'] & {
            user?: { id: string; fullName?: string; role?: string };
            shopAccess?: ShopAccessInfo;
          })
        | undefined;
      const ctx = ShopContext.current();
      const user = req?.user;
      const replay = ctx?.sync?.replay;

      const userId = input.actor?.userId ?? user?.id ?? ctx?.userId ?? null;
      let role = input.actor?.role;
      if (!role) {
        if (replay?.actor === 'corel') role = 'corel';
        else if (!user) role = userId ? 'member' : 'anonymous';
        else if (user.role === 'owner') role = 'owner';
        else role = req?.shopAccess?.isAdmin ? 'admin' : 'member';
      }
      const entry = this.repo.create({
        occurredAt: replay?.occurredAt ?? new Date(),
        shopId: input.shopId !== undefined ? input.shopId : (ctx?.shopId ?? req?.shopAccess?.shopId ?? null),
        userId,
        userName: (input.actor?.name ?? user?.fullName ?? null)?.slice(0, 120) ?? null,
        actorRole: role,
        action: input.action.slice(0, 60),
        entity: input.entity.slice(0, 80),
        entityId: input.entityId ? String(input.entityId).slice(0, 64) : null,
        summary: input.summary ? input.summary.slice(0, 500) : null,
        changes: sanitizeChanges(input.changes),
        method: (input.http?.method ?? req?.method ?? null)?.slice(0, 8) ?? null,
        path: (input.http?.path ?? req?.originalUrl?.split('?')[0] ?? null)?.slice(0, 300) ?? null,
        status: input.http?.status ?? null,
        ip: req?.ip ? req.ip.slice(0, 64) : null,
        userAgent: ((req?.headers?.['user-agent'] as string | undefined) ?? null)?.slice(0, 300) ?? null,
        replicaId: replay?.replicaId ?? null,
      });
      await this.repo.save(entry);
    } catch (err) {
      this.logger.error(`Denetim kaydı yazılamadı (${input.entity}/${input.action}): ${(err as Error).message}`);
    }
  }
}
