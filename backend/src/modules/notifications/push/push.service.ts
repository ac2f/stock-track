import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as webpush from 'web-push';
import { can } from '../../../common/shop/shop-permissions';
import type { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { keyFromSecret, open, seal } from '../../identity/secret-box';
import { ShopAccessInfo, ShopAccessService } from '../../shops/shop-access.service';
import { isReplicaRole } from '../../sync/sync-role';
import { PushSubscriptionRow } from './push-subscription.entity';

export interface PushMessage {
  title: string;
  body: string;
  /** Uygulama içi adres (/quotes?q=...). */
  link?: string | null;
  tag?: string;
}

/** Tarayıcı üreticilerinin bildirim sunucuları. Başka adres kabul edilmez: sunucuya istediği adrese istek attırılamasın. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

export function isPushEndpoint(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

/** Bu bildirimleri kim görür: işletme yöneticisi, sistem sahibi ve teklifleri görebilen çalışan. */
export const canSeeAlerts = (a: Pick<ShopAccessInfo, 'isOwner' | 'isAdmin' | 'permissions'>): boolean =>
  a.isOwner || a.isAdmin || can(a.permissions, 'quotes', 'read');

/**
 * Telefonun bildirim çubuğuna düşen bildirim (Web Push). Anahtar çifti ilk kullanımda üretilir, gizli yarısı
 * şifreli saklanır; ayrıca kurulum gerekmez. Gönderim hatası iş akışını bozmaz.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly box: Buffer;
  private keys?: { publicKey: string; privateKey: string };

  constructor(
    @InjectRepository(PushSubscriptionRow) private readonly subs: Repository<PushSubscriptionRow>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly access: ShopAccessService,
    config: ConfigService,
  ) {
    this.box = keyFromSecret(config.get<string>('jwt.refreshSecret') || 'stocktrack');
  }

  private async vapid(): Promise<{ publicKey: string; privateKey: string }> {
    if (this.keys) return this.keys;
    const read = async () => {
      const [r]: { id: string; pub: string; priv: string }[] = await this.ds.query(
        `SELECT id, vapid_public AS pub, vapid_private AS priv FROM system_settings WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`,
      );
      const privateKey = r?.priv ? open(r.priv, this.box) : null;
      return { row: r, keys: privateKey ? { publicKey: r.pub, privateKey } : null };
    };
    let cur = await read();
    if (!cur.keys) {
      if (!cur.row) throw new BadRequestException('Sistem ayarları henüz hazır değil; biraz sonra yeniden deneyin.');
      const fresh = webpush.generateVAPIDKeys();
      // Aynı anda iki istek: yalnız ilki yazar (eski değer koşulu), ikisi de yazılanı okur.
      await this.ds.query(`UPDATE system_settings SET vapid_public = $1, vapid_private = $2 WHERE id = $3 AND vapid_private = $4`, [
        fresh.publicKey, seal(fresh.privateKey, this.box), cur.row.id, cur.row.priv,
      ]);
      cur = await read();
    }
    return (this.keys = cur.keys!);
  }

  async publicKey(): Promise<string> {
    return (await this.vapid()).publicKey;
  }

  /** Cihaz bu işletmenin bildirimlerini alıyor mu? */
  has(shopId: string, userId: string, endpoint: string): Promise<boolean> {
    return this.subs.exists({ where: { shopId, userId, endpoint } });
  }

  async subscribe(shopId: string, user: AuthenticatedUser, sub: { endpoint: string; p256dh: string; auth: string }, origin?: string): Promise<void> {
    if (!isPushEndpoint(sub.endpoint)) throw new BadRequestException('Bu tarayıcının bildirim adresi tanınmadı.');
    // Ortak cihaz: aynı cihazdaki önceki kişinin kaydı kalmaz.
    await this.ds.query(`DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id <> $2`, [sub.endpoint, user.id]);
    await this.subs.upsert(
      { ...sub, shopId, userId: user.id, sessionId: user.sessionId ?? null, origin: origin && /^https:\/\/[^\s/]+$/.test(origin) ? origin : '' },
      ['endpoint', 'shopId'],
    );
    // Yeniden girişte aynı cihazın öteki işletmeleri de yeni oturuma geçer.
    await this.subs.update({ endpoint: sub.endpoint, userId: user.id }, { sessionId: user.sessionId ?? null, p256dh: sub.p256dh, auth: sub.auth });
  }

  /** Yeniden girişte ya da anahtar yenilenince: cihazın var olan kayıtlarını bu oturuma bağlar (yeni kayıt açmaz). */
  async touch(user: AuthenticatedUser, sub: { endpoint: string; p256dh: string; auth: string }): Promise<void> {
    await this.subs.update({ endpoint: sub.endpoint, userId: user.id }, { sessionId: user.sessionId ?? null, p256dh: sub.p256dh, auth: sub.auth });
  }

  async unsubscribe(shopId: string, userId: string, endpoint: string): Promise<void> {
    await this.subs.delete({ shopId, userId, endpoint });
  }

  /** İşletmenin açık oturumlu cihazlarına gönderir; kaç cihaza ulaştığını döndürür. `onlyUser`: deneme bildirimi. */
  async send(shopId: string, msg: PushMessage, onlyUser?: string): Promise<number> {
    if (isReplicaRole()) return 0;
    const rows: { id: string; user_id: string; role: string; endpoint: string; p256dh: string; auth: string; origin: string }[] = await this.ds.query(
      `SELECT p.id, p.user_id, u.role, p.endpoint, p.p256dh, p.auth, p.origin
         FROM push_subscriptions p
         JOIN users u ON u.id = p.user_id AND u.is_active AND u.deleted_at IS NULL
         JOIN user_sessions s ON s.id = p.session_id AND s.revoked_at IS NULL AND s.expires_at > now()
        WHERE p.shop_id = $1 AND ($2::uuid IS NULL OR p.user_id = $2::uuid)`,
      [shopId, onlyUser ?? null],
    );
    if (!rows.length) return 0;
    const keys = await this.vapid();
    const payload = JSON.stringify({ title: msg.title, body: msg.body.slice(0, 400), shop: shopId, link: msg.link ?? null, tag: msg.tag });
    const sent = await Promise.all(
      rows.map(async (r) => {
        const info = await this.access.resolve({ id: r.user_id, role: r.role }, shopId).catch(() => null);
        if (!info || !canSeeAlerts(info)) return false;
        try {
          await webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload, {
            vapidDetails: { subject: r.origin || 'mailto:bildirim@example.com', ...keys },
            TTL: 86_400,
            urgency: 'high',
            timeout: 10_000,
          });
          return true;
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          // Kullanıcı bildirimi kapatmış ya da uygulamayı silmiş: kayıt artık işe yaramaz.
          if (code === 404 || code === 410) await this.subs.delete({ id: r.id });
          else this.logger.warn(`Telefon bildirimi gönderilemedi (${code ?? (err as Error).message})`);
          return false;
        }
      }),
    );
    return sent.filter(Boolean).length;
  }
}
