import { Column, Entity } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

export const SETUP_STEPS = ['business', 'catalog', 'stock', 'team'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export type SetupStatus = 'pending' | 'completed' | 'dismissed';

/** İlk kurulum sihirbazının işletme başına ilerlemesi (sunucuda tutulur; başka cihazdan da devam edilir). */
@Entity('shop_setups')
export class ShopSetup extends ShopScopedEntity {
  @Column({ type: 'varchar', length: 12, default: 'pending' })
  status: SetupStatus;

  /** Tamamlanan ya da atlanan adımlar. */
  @Column({ name: 'done_steps', type: 'jsonb', default: () => "'[]'" })
  doneSteps: SetupStep[];

  @Column({ name: 'skipped_steps', type: 'jsonb', default: () => "'[]'" })
  skippedSteps: SetupStep[];

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;
}
