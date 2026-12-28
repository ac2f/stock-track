import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Bir yıldan eski denetim kayıtlarının sıkıştırılmış arşivi: işletme ve Türkiye günü başına bir satır. `data`,
 * o günün `audit_logs` satırlarının (satır başına bir JSON) gzip hâlidir. Ekranda aranmaz, ay ay indirilir.
 * `audit_logs` gibi yalnız eklenir; saklama süresi ve KVKK karartması aynı bakım bayrağıyla işler.
 */
@Entity('audit_archives')
@Index('ix_audit_archives_shop_day', ['shopId', 'day'])
export class AuditArchive {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'shop_id', type: 'uuid', nullable: true })
  shopId: string | null;

  /** Kayıtların Türkiye günü. */
  @Column({ type: 'date' })
  day: string;

  @Column({ name: 'row_count', type: 'int' })
  rowCount: number;

  /** Bu parçada kaydı olan kullanıcılar (arşivin tamamını açmadan bir kişinin kayıtlarını bulmak için). */
  @Column({ name: 'user_ids', type: 'uuid', array: true, default: () => "'{}'" })
  userIds: string[];

  /** İçlerinden başarılı işlem yapmış olanlar ("bu işletmede çalışmış mı" sorusu). */
  @Column({ name: 'worker_ids', type: 'uuid', array: true, default: () => "'{}'" })
  workerIds: string[];

  @Column({ type: 'bytea', select: false })
  data: Buffer;
}
