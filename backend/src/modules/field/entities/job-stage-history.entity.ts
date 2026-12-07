import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

/** Bir işin aşama değişimi geçmişi (kim, ne zaman, nereden nereye). Aşama adı o günkü haliyle saklanır. */
@Entity('job_stage_history')
export class JobStageHistory extends ShopScopedEntity {
  @Index()
  @Column({ name: 'job_id', type: 'uuid' })
  jobId: string;

  @Column({ name: 'from_stage_name', type: 'varchar', length: 40, nullable: true })
  fromStageName?: string | null;

  @Column({ name: 'to_stage_id', type: 'uuid', nullable: true })
  toStageId?: string | null;

  @Column({ name: 'to_stage_name', type: 'varchar', length: 40 })
  toStageName: string;

  @Column({ name: 'changed_by_id', type: 'uuid', nullable: true })
  changedById?: string | null;

  @Column({ name: 'changed_by_name', type: 'varchar', length: 120, nullable: true })
  changedByName?: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  note?: string | null;
}
