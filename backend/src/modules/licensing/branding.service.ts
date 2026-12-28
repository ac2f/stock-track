import { updateColumns } from '../../common/utils/update-columns.util';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemSetting } from '../settings/entities/system-setting.entity';
import { UpdateBrandingDto } from './dto/licensing.dto';
import { DEFAULT_PRODUCT_NAME, setProductName } from './product-brand';

/** Kurulumun marka bilgisi: giriş ekranı, başlık, destek iletişimi (oturumsuz okunur). */
export interface BrandingView {
  productName: string;
  logoUrl: string;
  supportEmail: string;
  supportPhone: string;
  supportUrl: string;
}

/**
 * Beyaz etiket: yazılımı kendi adıyla kuran firma ürün adını, logosunu ve destek iletişimini Platform ekranından
 * yazar; arayüzde sabit "StockTrack" yerine bu ad görünür.
 */
@Injectable()
export class BrandingService implements OnModuleInit {
  private memo: { at: number; view: BrandingView } | null = null;

  constructor(@InjectRepository(SystemSetting) private readonly repo: Repository<SystemSetting>) {}

  async onModuleInit(): Promise<void> {
    await this.get().catch(() => undefined);
  }

  /** Oturumsuz uç için: dakikalık bellek kopyası (her giriş ekranı açılışında veritabanına gidilmesin). */
  async cached(): Promise<BrandingView> {
    if (this.memo && Date.now() - this.memo.at < 60_000) return this.memo.view;
    return this.get();
  }

  private async row(): Promise<SystemSetting> {
    const [existing] = await this.repo.find({ order: { createdAt: 'ASC' }, take: 1 });
    return existing ?? this.repo.save(this.repo.create({}));
  }

  async get(): Promise<BrandingView> {
    const s = await this.row();
    const view: BrandingView = {
      productName: s.productName?.trim() || DEFAULT_PRODUCT_NAME,
      logoUrl: s.productLogoUrl ?? '',
      supportEmail: s.supportEmail ?? '',
      supportPhone: s.supportPhone ?? '',
      supportUrl: s.supportUrl ?? '',
    };
    setProductName(view.productName);
    this.memo = { at: Date.now(), view };
    return view;
  }

  async update(dto: UpdateBrandingDto): Promise<BrandingView> {
    await updateColumns(this.repo, await this.row(), (s) => {
      if (dto.productName !== undefined) s.productName = dto.productName.trim() || DEFAULT_PRODUCT_NAME;
      if (dto.logoUrl !== undefined) s.productLogoUrl = dto.logoUrl.trim();
      if (dto.supportEmail !== undefined) s.supportEmail = dto.supportEmail.trim();
      if (dto.supportPhone !== undefined) s.supportPhone = dto.supportPhone.trim();
      if (dto.supportUrl !== undefined) s.supportUrl = dto.supportUrl.trim();
    });
    return this.get();
  }
}
