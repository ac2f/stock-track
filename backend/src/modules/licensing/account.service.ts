import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Limits, LimitSummary, mergeOverride } from '../../common/licensing/limits';
import { ShopActor, ShopAccessService } from '../shops/shop-access.service';
import { AccountLimits, LimitsService } from './limits.service';
import { SessionsService, SessionView } from './sessions.service';

/** Platform ekranındaki işletme satırı: paket, limit, kullanım ve aşım. */
export interface BusinessLimitRow extends LimitSummary {
  shopId: string;
  name: string;
  plan: string;
  planName: string | null;
  /** İşletmeye özel (paketi ezen) değerler. */
  override: Partial<Limits>;
}

/**
 * Limit ve cihaz oturumu görünümleri. Yetki: işletme tarafında yalnız işletmenin (ana dükkânın) yöneticisi,
 * Platform tarafında sistem sahibi (controller rolü). Birden çok işletmeye üye kullanıcı için kural:
 * cihaz sayısı HER işletmede ayrı sayılır; giriş, üyesi olduğu işletmelerden herhangi biri doluysa engellenir
 * (docs/LISANSLAMA.md › Birden çok işletme).
 */
@Injectable()
export class AccountService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly limits: LimitsService,
    private readonly sessions: SessionsService,
    private readonly access: ShopAccessService,
  ) {}

  /** Bu dükkânın işletmesi: limitler, kullanım, kalan haklar (yöneticiler için). */
  async accountOf(actor: ShopActor, shopId: string): Promise<AccountLimits> {
    const mine = await this.access.resolve(actor, shopId);
    if (!mine.isOwner && !mine.isAdmin) throw new ForbiddenException('Limitleri yalnız işletme yöneticisi görür.');
    const acc = await this.limits.account(shopId);
    if (!acc) throw new NotFoundException('Dükkân bulunamadı.');
    return acc;
  }

  /**
   * Ekleme ekranları için kullanım özeti (stok/cari/bekleyen teklif): işletmenin HERHANGİ bir üyesi görür (çalışan
   * da yeni kayıt açabildiği için "limit doldu" açıklamasını görmeli). Paket/ücret/diğer limitler dönmez.
   */
  async usageOf(actor: ShopActor, shopId: string): Promise<Record<'stockItems' | 'pendingQuotes' | 'customers', { limit: number | null; used: number; remaining: number | null }>> {
    await this.access.resolve(actor, shopId); // üye değilse 403
    const acc = await this.limits.account(shopId);
    if (!acc) throw new NotFoundException('Dükkân bulunamadı.');
    const pick = (k: 'stockItems' | 'pendingQuotes' | 'customers') => ({ limit: acc.limits[k], used: acc.usage[k], remaining: acc.remaining[k] });
    return { stockItems: pick('stockItems'), pendingQuotes: pick('pendingQuotes'), customers: pick('customers') };
  }

  /** İşletmenin (ana dükkânın) yöneticisi mi, sistem sahibi mi? Değilse 403; ana dükkân kimliğini verir. */
  private async requireRootAdmin(actor: ShopActor, shopId: string): Promise<{ rootId: string; isOwner: boolean }> {
    const root = await this.limits.rootOf(shopId);
    if (!root) throw new NotFoundException('Dükkân bulunamadı.');
    const info = await this.access.resolve(actor, root.id).catch(() => null);
    if (!info || (!info.isOwner && !info.isAdmin)) {
      throw new ForbiddenException('Cihaz oturumlarını yalnız ana işletmenin yöneticisi görebilir.');
    }
    return { rootId: root.id, isOwner: info.isOwner };
  }

  async groupSessions(actor: ShopActor, shopId: string, currentSid: string | null): Promise<SessionView[]> {
    const { rootId } = await this.requireRootAdmin(actor, shopId);
    return this.sessions.listGroup(rootId, currentSid);
  }

  async revokeGroupSession(actor: ShopActor, shopId: string, sessionId: string): Promise<void> {
    const { rootId, isOwner } = await this.requireRootAdmin(actor, shopId);
    await this.sessions.revokeInGroup(rootId, sessionId, actor.id, isOwner ? 'owner' : 'admin');
  }

  // ── Platform (sistem sahibi) ──

  /** Bütün ana işletmelerin limit/kullanım özeti (şubeler ana işletmeyle birlikte sayılır). */
  async overview(): Promise<BusinessLimitRow[]> {
    const roots: { id: string; name: string; plan: string; limits: unknown }[] = await this.dataSource.query(
      `SELECT id, name, plan, limits FROM shops WHERE parent_shop_id IS NULL AND deleted_at IS NULL ORDER BY name LIMIT 1000`,
    );
    const out: BusinessLimitRow[] = [];
    for (const r of roots) {
      const acc = await this.limits.account(r.id);
      if (acc) out.push(this.row(r, acc));
    }
    return out;
  }

  async businessLimits(shopId: string): Promise<BusinessLimitRow> {
    const root = await this.limits.rootOf(shopId);
    if (!root) throw new NotFoundException('İşletme bulunamadı.');
    const acc = (await this.limits.account(root.id))!;
    return this.row({ id: root.id, name: root.name, plan: root.plan, limits: root.limits }, acc);
  }

  private row(r: { id: string; name: string; plan: string; limits: unknown }, acc: AccountLimits): BusinessLimitRow {
    return {
      shopId: r.id,
      name: r.name,
      plan: r.plan,
      planName: acc.plan.name,
      limits: acc.limits,
      usage: acc.usage,
      remaining: acc.remaining,
      over: acc.over,
      override: mergeOverride(r.limits, {}),
    };
  }

  /** İşletmeye özel limit: sayı → o değer, null → sınırsız, 'plan' → özel değeri kaldır. */
  async setOverride(shopId: string, patch: Record<string, unknown>): Promise<BusinessLimitRow> {
    const root = await this.limits.rootOf(shopId);
    if (!root) throw new NotFoundException('İşletme bulunamadı.');
    const next = mergeOverride(root.limits, patch);
    await this.dataSource.query(`UPDATE shops SET limits = $2::jsonb, updated_at = now() WHERE id = $1`, [root.id, JSON.stringify(next)]);
    return this.businessLimits(root.id);
  }
}
