import { randomBytes } from 'crypto';
import { Injectable } from '@nestjs/common';

/**
 * Çok adımlı akışlarda (tutar gir → yöntem seç → onayla) sohbetin nerede
 * kaldığını tutar. Bellekte tutulur: sunucu yeniden başlarsa yarım kalan akış
 * düşer, kullanıcı menüden yeniden başlar — kalıcı veri değildir.
 */
export interface Session {
  /** Beklenen metin girdisi; yoksa kullanıcı menüde geziyor demektir. */
  awaiting?:
    | 'customer-search'
    | 'stock-search'
    | 'payment-amount'
    | 'settle-amount'
    | 'ledger-amount';
  data: Record<string, string>;
  updatedAt: number;
}

/** Bir oturum bu süre boyunca dokunulmazsa düşer. */
const TTL_MS = 15 * 60 * 1000;

@Injectable()
export class TelegramSessionService {
  private readonly sessions = new Map<string, Session>();
  /** İşlenen olayın göndereni. Olaylar sırayla işlendiği için tek alan yeter (bot servisindeki `access` gibi). */
  private actor = 0;
  /**
   * Sohbetin çalıştığı dükkân. Akış oturumundan ayrı tutulur: menüye dönmek
   * ya da oturumun süresinin dolması seçimi unutturmaz (yeniden başlatma
   * unutturur; o zaman ilk dükkâna dönülür).
   */
  private readonly shops = new Map<number, string>();

  /** Bundan sonraki oturum işlemleri bu kişinindir: aynı gruptaki iki kişinin yarım işlemleri karışmaz. */
  actAs(userId: number): void {
    this.actor = userId;
  }

  private key(chatId: number): string {
    return `${chatId}:${this.actor}`;
  }

  /** Onay ekranının anahtarı: düğme yalnız kendi gösterdiği işlemi onaylar, eski mesajdaki düğme geçmez. */
  newConfirm(chatId: number): string {
    const confirm = randomBytes(6).toString('hex');
    this.patch(chatId, { data: { confirm } });
    return confirm;
  }

  /** Onayı harcar; anahtar bu oturumun son onay ekranına ait değilse false. */
  takeConfirm(chatId: number, confirm: string | undefined): boolean {
    const s = this.get(chatId);
    if (!confirm || s.data.confirm !== confirm) return false;
    delete s.data.confirm;
    return true;
  }

  shopOf(chatId: number): string | undefined {
    return this.shops.get(chatId);
  }

  setShop(chatId: number, shopId: string): void {
    this.shops.set(chatId, shopId);
  }

  get(chatId: number): Session {
    const existing = this.sessions.get(this.key(chatId));
    if (existing && Date.now() - existing.updatedAt < TTL_MS) {
      return existing;
    }
    const fresh: Session = { data: {}, updatedAt: Date.now() };
    this.sessions.set(this.key(chatId), fresh);
    return fresh;
  }

  /** Oturumu günceller (kısmi). Verilen alanlar birleştirilir. */
  patch(chatId: number, patch: Partial<Session>): Session {
    const s = this.get(chatId);
    const next: Session = {
      ...s,
      ...patch,
      data: { ...s.data, ...(patch.data ?? {}) },
      updatedAt: Date.now(),
    };
    this.sessions.set(this.key(chatId), next);
    return next;
  }

  /** Beklenen girdiyi temizler (akış tamamlandı/iptal edildi). */
  clearAwaiting(chatId: number): void {
    this.patch(chatId, { awaiting: undefined });
  }

  /** Akışı tamamen sıfırlar (ana menüye dönüş). */
  reset(chatId: number): void {
    this.sessions.set(this.key(chatId), { data: {}, updatedAt: Date.now() });
  }

  /** Süresi dolmuş oturumları temizler (bellek sızıntısını önler). */
  sweep(): void {
    const now = Date.now();
    for (const [key, s] of this.sessions) {
      if (now - s.updatedAt > TTL_MS) this.sessions.delete(key);
    }
  }
}
