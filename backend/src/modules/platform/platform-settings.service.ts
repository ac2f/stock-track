import { updateColumns } from '../../common/utils/update-columns.util';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemSetting } from '../settings/entities/system-setting.entity';
import { UpdatePlatformSettingsDto } from './dto/platform.dto';

export type CustomerRegistrationMode = 'open' | 'approval' | 'closed';
export const CUSTOMER_REGISTRATION_MODES: readonly CustomerRegistrationMode[] = ['open', 'approval', 'closed'];

export interface PlatformSettingsView {
  registrationOpen: boolean;
  registrationAutoApprove: boolean;
  trialDays: number;
  /** Müşteri hesabı kaydı: açık (hemen etkin) / onaylı / kapalı. */
  customerRegistration: CustomerRegistrationMode;
  /** Gelişmiş mali özellikler: işletmeye özel değer yoksa geçerli platform varsayılanı. */
  advancedFinance: boolean;
  /** Vitrin ana anahtarı (herkese açık işletme sayfaları). */
  showcaseEnabled: boolean;
  /** Yorum ana anahtarı. */
  reviewsEnabled: boolean;
}

function customerMode(value: unknown): CustomerRegistrationMode {
  return (CUSTOMER_REGISTRATION_MODES as readonly unknown[]).includes(value) ? (value as CustomerRegistrationMode) : 'open';
}

/** Platform (kiralama) ayarları: kayıt açık mı, onay gerekir mi, deneme süresi. */
@Injectable()
export class PlatformSettingsService {
  constructor(@InjectRepository(SystemSetting) private readonly repo: Repository<SystemSetting>) {}

  private async row(): Promise<SystemSetting> {
    const [existing] = await this.repo.find({ order: { createdAt: 'ASC' }, take: 1 });
    return existing ?? this.repo.save(this.repo.create({}));
  }

  async get(): Promise<PlatformSettingsView> {
    const s = await this.row();
    return {
      registrationOpen: s.registrationOpen,
      registrationAutoApprove: s.registrationAutoApprove,
      trialDays: s.trialDays,
      customerRegistration: customerMode(s.customerRegistration),
      advancedFinance: !!s.advancedFinance,
      showcaseEnabled: s.showcaseEnabled !== false,
      reviewsEnabled: s.reviewsEnabled !== false,
    };
  }

  async update(dto: UpdatePlatformSettingsDto): Promise<PlatformSettingsView> {
    await updateColumns(this.repo, await this.row(), (s) => {
      if (dto.registrationOpen !== undefined) s.registrationOpen = dto.registrationOpen;
      if (dto.registrationAutoApprove !== undefined) s.registrationAutoApprove = dto.registrationAutoApprove;
      if (dto.trialDays !== undefined) s.trialDays = dto.trialDays;
      if (dto.customerRegistration !== undefined) s.customerRegistration = dto.customerRegistration;
      if (dto.advancedFinance !== undefined) s.advancedFinance = dto.advancedFinance;
      if (dto.showcaseEnabled !== undefined) s.showcaseEnabled = dto.showcaseEnabled;
      if (dto.reviewsEnabled !== undefined) s.reviewsEnabled = dto.reviewsEnabled;
    });
    return this.get();
  }
}
