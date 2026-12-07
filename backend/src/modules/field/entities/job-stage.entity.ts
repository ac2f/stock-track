import { Column, Entity } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

/**
 * İş emri aşaması (tasarım → onay → üretim → montaj → teslim). İşletme kendi sırasını düzenler;
 * hiç tanımlanmamışsa ilk okumada varsayılan beş aşama yazılır (field.util.ts DEFAULT_STAGES).
 */
@Entity('job_stages')
export class JobStage extends ShopScopedEntity {
  @Column({ type: 'varchar', length: 40 })
  name: string;

  @Column({ type: 'int', default: 0 })
  position: number;
}
