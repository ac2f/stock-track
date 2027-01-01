import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Eski kayıtların biçimlenmesinde (format-backfill.ts) değişen alanın önceki değeri. Kişisel veri taşır: müşteri bilgileri
 * silinince ona ait satırlar da silinir (customer-traces.ts), işletme silinince `shop_id` ile gider. Eşitlenmez.
 */
@Entity('format_changes')
@Index(['recordId'])
export class FormatChange {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'shop_id', type: 'uuid', nullable: true })
  shopId: string | null;

  @Column({ name: 'table_name', type: 'varchar', length: 63 })
  tableName: string;

  @Column({ name: 'record_id', type: 'uuid' })
  recordId: string;

  @Column({ name: 'column_name', type: 'varchar', length: 63 })
  columnName: string;

  @Column({ name: 'old_value', type: 'text' })
  oldValue: string;

  @Column({ name: 'new_value', type: 'text' })
  newValue: string;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;
}
