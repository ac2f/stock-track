import { SetMetadata } from '@nestjs/common';

/**
 * Hesap türü. 'business': sistem sahibi ve işletme personeli (bugüne kadarki tüm hesaplar);
 * 'customer': sektör dışı müşteri hesabı (docs/MUSTERI-HESABI.md).
 */
export type AccountKind = 'business' | 'customer';

export const ACCOUNT_KIND_KEY = 'account:kind';

/** Bir rotanın kabul ettiği hesap türleri. Tanım yoksa yalnız 'business' (güvenli varsayılan). */
export type AccountKindRule = 'business' | 'customer' | 'any';

/**
 * Yalnız müşteri hesaplarına açık rota/controller (müşteri paneli). İşletme hesabı 403 alır:
 * işletme personeli müşteri adına talep açamaz, teklif onaylayamaz.
 */
export const CustomerAccountOnly = () => SetMetadata(ACCOUNT_KIND_KEY, 'customer' satisfies AccountKindRule);

/** Her iki hesap türüne açık rota (ör. oturum bilgisi `/auth/me`). */
export const AnyAccountKind = () => SetMetadata(ACCOUNT_KIND_KEY, 'any' satisfies AccountKindRule);

export function isCustomerKind(kind: unknown): boolean {
  return kind === 'customer';
}
