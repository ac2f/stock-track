import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/** Kullanıcının bir işletmede 🔔 kutusunu en son açtığı an (sonrası okunmamış sayılır). */
@Entity('notification_reads')
@Index(['userId', 'shopId'], { unique: true })
export class NotificationRead extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  @Column({ name: 'read_at', type: 'timestamptz' })
  readAt: Date;
}
