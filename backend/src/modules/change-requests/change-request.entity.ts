import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Shop } from '../shops/entities/shop.entity';

export enum ChangeRequestStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled',
}

/**
 * Sistem sahibi onayına giden değişiklik talebi.
 *
 * İşletme bir değişiklik ister (katalog türü ekleme/silme, işletme bilgisi, logo …); değişiklik
 * hemen UYGULANMAZ, burada bekler. Sistem sahibi Platform › Onay bekleyenler'den inceler; ancak
 * onayda uygulanır (bkz. ChangeRequestsService.approve). Reddedilen ya da geri çekilen talep hiçbir
 * şey değiştirmez.
 *
 * Talep iki işletmeye değil tek işletmeye aittir ama sistem sahibi bütün işletmelerinkini
 * listelediğinden dükkân süzgecine BAĞLI DEĞİLDİR (ShopScopedEntity değil); erişimi servis denetler.
 * Yerel sunucuya eşitlenmez (onay merkezde yapılır; bkz. sync-tables.ts).
 *
 * Aynı işletmenin aynı tür + konu için en çok BİR bekleyen talebi olur (kısmi tekil dizin):
 * yenisi eskisini günceller (işletme bilgisi, logo) ya da eskisi döner (aynı katalog kaydı).
 */
@Entity('change_requests')
@Index(['status', 'createdAt'])
@Index(['shopId', 'status'])
@Index('uq_change_requests_pending_subject', ['shopId', 'type', 'subjectKey'], {
  unique: true,
  where: `status = 'pending' AND deleted_at IS NULL`,
})
export class ChangeRequest extends BaseEntity {
  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  @ManyToOne(() => Shop, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'shop_id' })
  shop?: Shop;

  /** Talep türü (change-request.types.ts › ChangeRequestType). */
  @Column({ type: 'varchar', length: 40 })
  type: string;

  /**
   * Tekilleştirme anahtarı: aynı tür içinde neyin değiştiği (silinecek kaydın kimliği, ürün türünün
   * özellik anahtarı …). İşletme bilgisi ve logo gibi işletme başına tek olanlarda boştur.
   */
  @Column({ name: 'subject_key', type: 'varchar', length: 300, default: '' })
  subjectKey: string;

  @Column({ type: 'varchar', length: 16, default: ChangeRequestStatus.PENDING })
  status: ChangeRequestStatus;

  /** Listede görünen kısa özet ("Yeni ürün türü: Pleksi · Beyaz · 3 mm"). */
  @Column({ type: 'varchar', length: 300, default: '' })
  title: string;

  /** Önerilen veri (türe göre biçimi değişir). */
  @Column({ type: 'jsonb', default: {} })
  proposed: Record<string, unknown>;

  /** Talep anındaki mevcut verinin anlık görüntüsü (fark görünümü ve çakışma denetimi için). */
  @Column({ type: 'jsonb', default: {} })
  snapshot: Record<string, unknown>;

  /** İsteyenin gerekçesi / açıklaması. */
  @Column({ type: 'text', nullable: true })
  reason: string | null;

  /** Ek (bekleyen logo PNG'si). Listelerde taşınmaz; yalnız önizleme ucu okur. */
  @Column({ type: 'bytea', nullable: true, select: false })
  attachment?: Buffer | null;

  @Column({ name: 'attachment_type', type: 'varchar', length: 40, nullable: true })
  attachmentType: string | null;

  @Column({ name: 'requested_by_id', type: 'uuid', nullable: true })
  requestedById: string | null;

  @Column({ name: 'requested_by_name', type: 'varchar', length: 200, default: '' })
  requestedByName: string;

  @Column({ name: 'decided_by_id', type: 'uuid', nullable: true })
  decidedById: string | null;

  @Column({ name: 'decided_by_name', type: 'varchar', length: 200, nullable: true })
  decidedByName: string | null;

  @Column({ name: 'decision_note', type: 'text', nullable: true })
  decisionNote: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  /** Onayda uygulamanın sonucu (açılan kaydın kimliği vb.). */
  @Column({ name: 'applied_result', type: 'jsonb', nullable: true })
  appliedResult: Record<string, unknown> | null;
}
