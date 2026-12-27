import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { normalizePhone } from '../../common/utils/phone.util';
import { OPEN_REQUEST_STATUSES, QuoteRequest, type ShowcasePick } from '../customer-accounts/entities/quote-request.entity';
import { formatMoney } from '../notifications/customer/customer-notice.util';
import type { ShowcaseQuoteRequestDto } from './dto/showcase.dto';
import { PublicShowcaseService, type PublicPriceType } from './public-showcase.service';

/** Aynı numaranın bir işletmede yanıt bekleyen isteği. */
export const MAX_OPEN_PER_PHONE = 3;
/** Aynı numaranın bütün işletmelere 24 saatte gönderebileceği istek. */
export const MAX_PER_PHONE_DAY = 10;
/** Bir işletmenin vitrininden 24 saatte alınan istek (istek seline karşı). */
export const MAX_PER_SHOP_DAY = 100;

const UNIT: Record<string, string> = { area: 'm²', length: 'metre', piece: 'adet', time: 'saat', weight: 'kg' };
const round2 = (n: number) => Math.round(n * 100) / 100;
const tr = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 3 });

/**
 * Numara farklı yazılsa da (+90, boşluk, dahili, yanına ikinci numara) aynı sayılsın. Yeni gelen ve kayıtlı numara aynı
 * kuralla okunur; ayrı kurallarla okununca yanına ek yazılan numara sınıra takılmıyordu.
 */
export const phoneKey = (raw: string): string => (normalizePhone(raw) ?? raw.replace(/\D/g, '')).slice(-10);

/** Kişinin seçtiği hizmet, ölçü ve miktar; tahmini tutar vitrindeki hesaplayıcıyla aynı kuralla sunucuda bulunur. */
export function showcasePick(t: PublicPriceType, rawMeasure: number | null | undefined, rawQuantity: number): ShowcasePick {
  // Teklif satırı ölçüyü ve miktarı iki haneyle saklar; istek de aynı sayıyla dursun.
  const quantity = round2(rawQuantity);
  const m = t.measureLabel && rawMeasure != null ? round2(rawMeasure) : null;
  const tier = !t.measureLabel
    ? t.tiers[0]
    : m == null
      ? undefined
      : t.tiers.find((x) => (x.minMeasure == null || m >= x.minMeasure) && (x.maxMeasure == null || m < x.maxMeasure));
  return {
    typeId: t.id,
    typeName: t.name,
    measureLabel: t.measureLabel,
    measure: m,
    quantity,
    unit: tier?.unit ?? t.unit,
    estimate: tier ? round2(tier.price * quantity) : null,
    currency: tier?.currency ?? null,
  };
}

/** Vitrinden üye olmadan gönderilen teklif isteği: işletmenin "Gelen talepler"ine düşer. Yalnız düğmeyi açan işletmede çalışır. */
@Injectable()
export class ShowcaseRequestService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly showcase: PublicShowcaseService,
    private readonly events: EventEmitter2,
  ) {}

  async create(slug: string, dto: ShowcaseQuoteRequestDto): Promise<{ ok: true }> {
    const { shopId, accepts } = await this.showcase.requestTarget(slug);
    if (!accepts) throw new NotFoundException('Bu işletme vitrinden teklif isteği almıyor.');
    const type = (await this.showcase.priceList(slug)).find((t) => t.id === dto.serviceTypeId);
    if (!type) throw new BadRequestException('Hizmet artık vitrinde değil. Sayfayı yenileyip tekrar seçin.');
    const pick = showcasePick(type, dto.measure, dto.quantity);
    const phone = phoneKey(dto.phone);

    const saved = await ShopContext.forShop(shopId, () =>
      this.ds.transaction(async (m) => {
        // Sayım ve kayıt numara kilidiyle: aynı anda gönderilenler sınırı aşamaz.
        await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`vitrin-istek:${phone}`]);
        const rows: { phone: string; here: boolean; open: boolean; day: boolean }[] = await m.query(
          `SELECT contact_phone AS phone, shop_id = $1 AS here, status = ANY($2) AS open, created_at > now() - interval '24 hours' AS day
             FROM quote_requests
            WHERE source = 'showcase' AND deleted_at IS NULL
              AND (created_at > now() - interval '24 hours' OR (shop_id = $1 AND status = ANY($2)))`,
          [shopId, OPEN_REQUEST_STATUSES],
        );
        const same = rows.filter((r) => phoneKey(r.phone) === phone);
        const n = {
          open: same.filter((r) => r.here && r.open).length,
          phone_day: same.filter((r) => r.day).length,
          shop_day: rows.filter((r) => r.here && r.day).length,
        };
        if (n.open >= MAX_OPEN_PER_PHONE) {
          throw new ConflictException(`Bu işletmede yanıt bekleyen ${MAX_OPEN_PER_PHONE} isteğiniz var. İşletmenin size dönmesini bekleyin.`);
        }
        if (n.phone_day >= MAX_PER_PHONE_DAY || n.shop_day >= MAX_PER_SHOP_DAY) {
          throw new HttpException('Bugün için istek sınırına ulaşıldı. Yarın tekrar deneyin ya da işletmeyi arayın.', HttpStatus.TOO_MANY_REQUESTS);
        }
        return m.save(
          m.create(QuoteRequest, {
            accountId: null,
            source: 'showcase',
            showcasePick: pick,
            title: type.name.slice(0, 120),
            description: [
              pick.measure != null ? `${pick.measureLabel}: ${tr(pick.measure)}` : null,
              `Miktar: ${tr(pick.quantity)} ${UNIT[pick.unit] ?? ''}`.trim(),
              dto.note ? `Not: ${dto.note}` : null,
            ].filter(Boolean).join('\n'),
            // Adet dışı ölçülerde (m², metre) miktar açıklamadadır; talepteki "adet" 1 kalır.
            quantity: pick.unit === 'piece' ? Math.max(1, Math.round(pick.quantity)) : 1,
            contactName: dto.name,
            contactPhone: dto.phone,
            contactEmail: '',
            status: 'new',
          }),
        );
      }),
    );
    // Kayıt bittikten sonra. Kişinin adı, numarası ve notu yazılmaz: Telegram'da ve bildirim geçmişinde kalmasın.
    const estimate = pick.estimate != null ? ` (tahmini ${formatMoney(pick.estimate, pick.currency ?? undefined)})` : '';
    this.events.emit('customer-portal.activity', {
      shopId,
      subject: 'Vitrinden teklif isteği',
      body: `${type.name}, ${tr(pick.quantity)} ${UNIT[pick.unit] ?? ''}`.trim() + `${estimate}. Gelen talepler ekranından açın.`,
      relatedId: saved.id,
    });
    return { ok: true };
  }
}
