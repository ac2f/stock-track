import { Injectable } from '@nestjs/common';
import type { ChangeRequest } from './change-request.entity';
import type { ChangeRequestType, ChangeRow } from './change-request.types';

/**
 * Bir talep türünün onayda nasıl uygulanacağı. Uygulayıcılar ilgili modülde (katalog → materials,
 * işletme bilgisi → platform, logo → settings) açılışta kaydedilir; böylece talep modülü o modüllere
 * bağımlı olmaz (döngüsel bağımlılık yok).
 *
 * Uygulayıcı, talebin işletmesinin bağlamında (ShopContext.forShop) çalıştırılmalıdır; bunu
 * uygulayıcının kendisi yapar (talep modülü dükkân bağlamı açmaz).
 */
export interface ChangeRequestApplier {
  /**
   * Talep açıldıktan sonra değişmiş mevcut veri (çakışma). Boş dizi: çakışma yok. Çakışma varsa onay
   * yalnız "yine de uygula" (force) ile yapılır.
   */
  conflicts?(cr: ChangeRequest): Promise<string[]>;
  /** Değişikliği uygular. Dönen değer talebin `appliedResult` alanına yazılır. */
  apply(cr: ChangeRequest, attachment: Buffer | null): Promise<Record<string, unknown> | void>;
  /** Ret ya da geri çekmede yapılacak iş (ör. kendiliğinden açılmış türü pasife almak). */
  onReject?(cr: ChangeRequest): Promise<void>;
  /** Fark görünümü satırları; verilmezse önerilen alanlar düz listelenir. */
  rows?(cr: ChangeRequest): ChangeRow[];
}

@Injectable()
export class ChangeRequestAppliers {
  private readonly map = new Map<string, ChangeRequestApplier>();

  register(type: ChangeRequestType, applier: ChangeRequestApplier): void {
    this.map.set(type, applier);
  }

  get(type: string): ChangeRequestApplier | undefined {
    return this.map.get(type);
  }
}
