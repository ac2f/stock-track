import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

export const APPOINTMENT_KINDS = ['survey', 'install', 'delivery'] as const;
export type AppointmentKind = (typeof APPOINTMENT_KINDS)[number];
export const APPOINTMENT_STATUSES = ['planned', 'done', 'cancelled'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Keşif / montaj / teslim randevusu. İşe (`jobId`) ya da teklife (`quoteId`) bağlanabilir. */
@Entity('field_appointments')
@Index(['shopId', 'startsAt'])
export class FieldAppointment extends ShopScopedEntity {
  @Column({ name: 'quote_id', type: 'uuid', nullable: true })
  quoteId?: string | null;

  @Index()
  @Column({ name: 'job_id', type: 'uuid', nullable: true })
  jobId?: string | null;

  @Column({ type: 'varchar', length: 20 })
  kind: AppointmentKind;

  @Column({ type: 'varchar', length: 160 })
  title: string;

  @Column({ name: 'starts_at', type: 'timestamptz' })
  startsAt: Date;

  @Column({ name: 'duration_minutes', type: 'int', default: 60 })
  durationMinutes: number;

  @Column({ type: 'varchar', length: 300, nullable: true })
  address?: string | null;

  /** Atanan çalışanlar (kullanıcı kimlikleri; dükkân üyesi olmalı). */
  @Column({ name: 'assignee_ids', type: 'uuid', array: true, default: () => "'{}'" })
  assigneeIds: string[];

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note?: string | null;

  @Column({ type: 'varchar', length: 20, default: 'planned' })
  status: AppointmentStatus;

  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdById?: string | null;
}
