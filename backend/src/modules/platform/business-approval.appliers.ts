import { Injectable, OnModuleInit } from '@nestjs/common';
import { assertValidLogoPng } from '../../common/logo.util';
import { ShopContext } from '../../common/shop/shop-context';
import { ChangeRequestAppliers } from '../change-requests/change-request-appliers';
import { ChangeRequest } from '../change-requests/change-request.entity';
import { BUSINESS_FIELD_LABELS, FieldMap, sameValue } from '../change-requests/change-request.types';
import { currentDocumentValues } from '../settings/business-approval.service';
import { SettingsService } from '../settings/settings.service';
import { BusinessProfileService } from './business-profile.service';

/**
 * İşletme bilgisi ve logo taleplerinin onayda nasıl uygulanacağı. Profil alanları platform
 * (Shop), belge alanları ve logo ayarlar (AppSetting) tarafındadır; ikisi tek talepte birleşir.
 * Uygulama, talebin işletmesinin bağlamında yapılır.
 */
@Injectable()
export class BusinessApprovalAppliers implements OnModuleInit {
  constructor(
    private readonly appliers: ChangeRequestAppliers,
    private readonly profile: BusinessProfileService,
    private readonly settings: SettingsService,
  ) {}

  onModuleInit(): void {
    this.appliers.register('business_info', {
      conflicts: (cr) =>
        ShopContext.forShop(cr.shopId, async () => {
          const out: string[] = [];
          // Yalnız talebin değiştirdiği alanlar: anlık görüntüde duran öteki alanın değişmesi çakışma değildir.
          const compare = (section: 'profile' | 'document', keys: string[], now: Record<string, unknown>) => {
            const was = (cr.snapshot[section] ?? {}) as FieldMap;
            for (const k of keys) {
              if (!sameValue(was[k], now[k])) out.push(`"${BUSINESS_FIELD_LABELS[`${section}.${k}`] ?? k}" alanı değişmiş`);
            }
          };
          const prof = Object.keys((cr.proposed.profile ?? {}) as FieldMap);
          if (prof.length) compare('profile', prof, await this.profile.currentProfile(cr.shopId, prof));
          const doc = Object.keys((cr.proposed.document ?? {}) as FieldMap);
          if (doc.length) compare('document', doc, currentDocumentValues(await this.settings.getBusiness()));
          return out;
        }),
      apply: (cr) =>
        ShopContext.forShop(cr.shopId, async () => {
          const prof = (cr.proposed.profile ?? {}) as FieldMap;
          const doc = (cr.proposed.document ?? {}) as FieldMap;
          if (Object.keys(prof).length) await this.profile.applyApproved(cr.shopId, prof);
          if (Object.keys(doc).length) await this.settings.update(doc, true);
          return { profile: Object.keys(prof), document: Object.keys(doc) };
        }),
    });

    this.appliers.register('business_logo', {
      apply: (cr, attachment) =>
        ShopContext.forShop(cr.shopId, async () => {
          if (cr.proposed.action === 'remove') {
            await this.settings.setLogo(null);
            return { removed: true };
          }
          // Yüklemede doğrulanmıştır; saklamadan önce yeniden denetlenir (veri bozulmasına karşı).
          await this.settings.setLogo(assertValidLogoPng(attachment));
          return { bytes: attachment?.length ?? 0 };
        }),
      rows: (cr: ChangeRequest) => [
        {
          key: 'logo',
          label: 'Logo',
          before: (cr.snapshot as { hasLogo?: boolean }).hasLogo ? 'Mevcut logo' : 'Logo yok',
          after: cr.proposed.action === 'remove' ? 'Logo kaldırılacak' : 'Yeni logo (önizleme)',
        },
      ],
    });
  }
}
