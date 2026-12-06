import { Injectable } from '@nestjs/common';
import { assertValidLogoPng } from '../../common/logo.util';
import { ChangeRequestActor, ChangeRequestsService, ChangeRequestView } from '../change-requests/change-requests.service';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { SettingsService } from './settings.service';

/**
 * Belgelerde görünen işletme bilgisi alanları (UpdateBusinessDto) → onay bölümündeki ("document")
 * anahtarlar. İşletme sahibinin/yöneticisinin değiştirmesi onaya gider; portal adresi ve logo YOLU
 * zaten yalnız sistem sahibinindir (SettingsService.update).
 */
export const APPROVAL_DOCUMENT_FIELDS = ['businessName', 'businessAddress', 'businessPhone', 'businessTaxNo'] as const;
export type ApprovalDocumentField = (typeof APPROVAL_DOCUMENT_FIELDS)[number];

/** Ayarlar tarafından açılan onay talepleri: belge bilgileri ve logo. */
@Injectable()
export class BusinessApprovalService {
  constructor(
    private readonly settings: SettingsService,
    private readonly requests: ChangeRequestsService,
  ) {}

  /**
   * Onaya giden alanları dto'dan ayırıp talep açar; kalanını (portal adresi vb.) döndürür.
   * Mevcut değerle aynı olan alanlar talep açmaz.
   */
  async submitDocumentInfo(
    shopId: string,
    dto: UpdateBusinessDto,
    actor: ChangeRequestActor,
  ): Promise<{ rest: UpdateBusinessDto; request: ChangeRequestView | null }> {
    const rest: UpdateBusinessDto = { ...dto };
    const proposed: Record<string, unknown> = {};
    for (const f of APPROVAL_DOCUMENT_FIELDS) {
      if (dto[f] !== undefined) proposed[f] = dto[f].trim();
      delete rest[f];
    }
    if (!Object.keys(proposed).length) return { rest, request: null };
    const current = await this.settings.getBusiness();
    const snapshot = currentDocumentValues(current);
    const { request } = await this.requests.submit({
      shopId,
      type: 'business_info',
      title: 'İşletme bilgileri değişikliği',
      proposed: { document: proposed },
      snapshot: { document: snapshot },
      actor,
      strategy: 'merge',
    });
    return { rest, request };
  }

  /** Logo talebi: PNG katı doğrulanır, bekleyen logo talebi varsa yenisiyle değişir. */
  async submitLogo(shopId: string, png: Buffer | undefined, actor: ChangeRequestActor): Promise<ChangeRequestView> {
    const buf = assertValidLogoPng(png);
    const { request } = await this.requests.submit({
      shopId,
      type: 'business_logo',
      title: 'Logo değişikliği',
      proposed: { action: 'set', bytes: buf.length },
      snapshot: { hasLogo: !!(await this.settings.getBusiness()).hasLogo },
      attachment: buf,
      attachmentType: 'image/png',
      actor,
      strategy: 'replace',
    });
    return request!;
  }

  /** Logoyu kaldırma talebi. */
  async submitLogoRemoval(shopId: string, actor: ChangeRequestActor): Promise<ChangeRequestView> {
    const { request } = await this.requests.submit({
      shopId,
      type: 'business_logo',
      title: 'Logo kaldırma',
      proposed: { action: 'remove' },
      snapshot: { hasLogo: !!(await this.settings.getBusiness()).hasLogo },
      attachment: null,
      actor,
      strategy: 'replace',
    });
    return request!;
  }
}

/** Belge bilgisi alanlarının ŞU ANKİ değerleri (anlık görüntü / çakışma denetimi). */
export function currentDocumentValues(b: {
  name: string;
  address: string;
  phone: string;
  taxNo: string;
}): Record<ApprovalDocumentField, string> {
  return { businessName: b.name, businessAddress: b.address, businessPhone: b.phone, businessTaxNo: b.taxNo };
}
