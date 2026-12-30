import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/** person: şahıs (ad soyad) · company: firma (ünvan ve yetkili kişi). */
export type OwnerKind = 'person' | 'company';
/** draft: var olan işletmenin yöneticisinden türetildi, bakılmadı · pending: kayıt oldu, onay bekliyor · approved. */
export type OwnerStatus = 'draft' | 'pending' | 'approved';

/**
 * İşletme sahibi: bir sahibin birden çok işletmesi olabilir (`shops.owner_id`). Yalnız ad soyad ya da ünvan, telefon ve
 * e-posta tutulur; kimlik/vergi numarası İSTENMEZ ve SAKLANMAZ. Yalnız merkezde durur (yerel sunucuya gitmez).
 */
@Entity('business_owners')
export class BusinessOwner extends BaseEntity {
  @Column({ type: 'varchar', length: 10, default: 'person' })
  kind: OwnerKind;

  /** Şahısta ad soyad, firmada ünvan. */
  @Column({ type: 'varchar', length: 160 })
  name: string;

  /** Firmada yetkili kişi. */
  @Column({ name: 'contact_person', type: 'varchar', length: 120, nullable: true })
  contactPerson?: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  phone?: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  email?: string | null;

  /** Sahibin giriş hesabı (varsa): uygulamada "İşletmelerim" ve "Yeni işletme ekle" buna bakar. */
  @Index()
  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId?: string | null;

  @Column({ type: 'varchar', length: 10, default: 'pending' })
  status: OwnerStatus;

  /** Yalnız sistem sahibinin gördüğü not. */
  @Column({ type: 'text', nullable: true })
  note?: string | null;
}
