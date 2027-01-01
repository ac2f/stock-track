import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { trDateText } from '../../common/utils/tr-day.util';
import { PortalService } from '../portal/portal.service';
import { QuoteShareService } from '../quotes/services/quote-share.service';
import { SettingsService } from '../settings/settings.service';
import { PublicShowcaseService } from '../showcase/public-showcase.service';
import { QuoteCard, renderQuoteCard } from './quote-card';

export interface LinkPreview {
  title: string;
  description: string;
  /** API köküne göre resim yolu. */
  image?: { path: string; width: number; height: number; large: boolean };
  /** Arama motorları dizine almasın (kişiye özel bağlantı). */
  private: boolean;
}

type QuoteView = Awaited<ReturnType<QuoteShareService['publicView']>>;

const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);
const n = (v: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(v);
const UNITS: Record<string, string> = { area: 'm²', length: 'm', weight: 'kg', time: 'dk', piece: 'adet' };

/** Kalemin miktarı; belge ayrıntısı ayarının gizlediği ölçü burada da boştur. */
export function cardQuantity(it: { kind: string; quantity: number; measure?: { unit: string; value: number } | null }): string {
  if (!it.measure) return '';
  const service = it.kind === 'service';
  // Tabakada müşteriye anlamlı olan adettir; ebat kalemin adındadır.
  if (it.measure.unit === 'area' && !service) return `${n(it.quantity)} adet`;
  return `${n(it.measure.value)} ${service && it.measure.unit === 'time' ? 'saat' : (UNITS[it.measure.unit] ?? '')}`.trim();
}

const CACHE_LIMIT = 50;

/** Bağlantı önizlemeleri (WhatsApp, Telegram …). Yalnız bağlantının kendisinin gösterdiği bilgiler; görüntülenme sayılmaz. */
@Injectable()
export class LinkPreviewService {
  private readonly cards = new Map<string, Buffer>();

  constructor(
    private readonly quotes: QuoteShareService,
    private readonly portal: PortalService,
    private readonly showcase: PublicShowcaseService,
    private readonly settings: SettingsService,
  ) {}

  async page(kind: string, key: string): Promise<LinkPreview> {
    try {
      if (kind === 'teklif') return await this.quote(key);
      if (kind === 'portal') {
        const { businessName } = await this.portal.summary(key);
        return { title: `${businessName} · Hesap ekstreniz`, description: 'Ekstrenizi ve belgelerinizi görüntülemek için açın.', private: true };
      }
      if (kind === 'i') return await this.shop(key);
    } catch {
      // Geçersiz, iptal edilmiş ya da kapalı bağlantı: neden ayrıştırılmaz.
    }
    return { title: 'Bağlantı', description: 'Bu bağlantı geçersiz ya da artık kullanılmıyor.', private: true };
  }

  private async quote(token: string): Promise<LinkPreview> {
    const q = await this.quotes.publicView(token);
    return {
      title: `${q.business.name} · Teklif ${q.quoteNo}`,
      description: [
        q.revisedAt ? `Revize ${trDateText(q.revisedAt)}` : `Tarih ${trDateText(q.date)}`,
        `${q.items.length} kalem`,
        money(q.total, q.currency) + (q.equivalent ? ` (≈ ${money(q.equivalent.amount, q.equivalent.currency)})` : ''),
      ].join(' · '),
      // Sürüm adreste: teklif değişince uygulamalar eski resmi kullanmasın.
      image: { path: `/public/link-preview/teklif/${token}/kart.png?v=${q.revision.slice(0, 10)}`, width: 1200, height: 630, large: true },
      private: true,
    };
  }

  private async shop(slug: string): Promise<LinkPreview> {
    if (!/^[a-z0-9-]{1,60}$/i.test(slug)) throw new Error('slug');
    const s = await this.showcase.detail(slug);
    const place = [s.district, s.province].filter(Boolean).join(', ');
    const about = s.intro?.replace(/\s+/g, ' ').trim() || place || 'İşletme vitrini';
    return {
      title: s.name,
      description: about.length > 160 ? `${about.slice(0, 159).trimEnd()}…` : about,
      image: s.hasLogo ? { path: `/public/shops/${s.slug}/logo`, width: 512, height: 512, large: false } : undefined,
      private: false,
    };
  }

  async quoteCard(token: string): Promise<Buffer> {
    const q = await this.quotes.publicView(token);
    const logoPng = await this.settings.getLogo();
    const card = this.card(q, logoPng);
    const key = createHash('sha256').update(JSON.stringify({ ...card, logoPng: null })).update(logoPng ?? '').digest('hex');
    const known = this.cards.get(key);
    if (known) return known;
    const png = await renderQuoteCard(card);
    if (this.cards.size >= CACHE_LIMIT) this.cards.delete(this.cards.keys().next().value as string);
    this.cards.set(key, png);
    return png;
  }

  private card(q: QuoteView, logoPng: Buffer | null): QuoteCard {
    return {
      businessName: q.business.name,
      logoPng,
      quoteNo: q.quoteNo,
      dates: [`Tarih ${trDateText(q.date)}`, q.revisedAt ? `Revize ${trDateText(q.revisedAt)}` : ''].filter(Boolean).join(' · '),
      items: q.items.map((i) => ({ name: i.name, qty: cardQuantity(i) })),
      validity: q.validUntil ? `Geçerlilik ${trDateText(q.validUntil)}` : '',
      total: money(q.total, q.currency),
      equivalent: q.equivalent ? `≈ ${money(q.equivalent.amount, q.equivalent.currency)}` : '',
    };
  }
}
