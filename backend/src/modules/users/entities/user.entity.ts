import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { UserRole } from '../../../common/enums/user-role.enum';
import type { AccountKind } from '../../../common/decorators/account-kind.decorator';

/** Personel. Hem giriş yapan kullanıcı hem de iş kayıtlarında aktör. */
@Entity('users')
export class User extends BaseEntity {
  @Column({ name: 'full_name' })
  fullName: string;

  @Index({ unique: true })
  @Column()
  email: string;

  @Column({ type: 'varchar', nullable: true })
  phone?: string | null;

  // select:false → sorgu sonuçlarında parola hash'i taşınmaz.
  @Column({ name: 'password_hash', select: false })
  passwordHash: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.EMPLOYEE })
  role: UserRole;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  /**
   * Hesap türü: 'business' (işletme personeli, sistem sahibi) ya da 'customer' (sektör dışı müşteri hesabı;
   * bkz. docs/MUSTERI-HESABI.md). Müşteri hesabı hiçbir işletme ucuna giremez (AccountKindGuard), hiçbir
   * dükkânın üyesi olamaz ve yerel sunuculara eşitlenmez. Var olan kayıtlar 'business' kalır.
   */
  @Column({ type: 'varchar', length: 16, default: 'business' })
  kind: AccountKind;

  /**
   * Parola en son ne zaman değişti. Bundan ÖNCE verilmiş oturumlar (access/refresh) geçersizdir:
   * parolası değiştirilen ya da sıfırlanan hesabın eski oturumları (çalınmış token dahil) hemen düşer.
   */
  @Column({ name: 'password_changed_at', type: 'timestamptz', nullable: true })
  passwordChangedAt?: Date | null;

  /**
   * Telegram kullanıcı kimliği (botta /idx ile öğrenilir). Doluysa bu kişi
   * Telegram botunda yalnız üye olduğu dükkânları, kendi izinleriyle görür.
   */
  @Column({ name: 'telegram_user_id', type: 'varchar', length: 32, nullable: true, unique: true })
  telegramUserId?: string | null;

  /**
   * JSON'a (API yanıtına) dönüştürülürken YALNIZ kimlik ve ad yazılır. Kullanıcı
   * kaydı satış, ödeme, alış ve iş kayıtlarına "yapan kişi" olarak gömülür; e-posta,
   * telefon, rol ve Telegram kimliği o yanıtlarla birlikte gitmemeli (başka
   * işletmenin kullanıcısı, sistem sahibi ...). Tam görünüm gerekiyorsa
   * açıkça bir görünüm üretilir (bkz. UsersService.toAdminView, MemberView).
   */
  toJSON(): { id: string; fullName: string } {
    return { id: this.id, fullName: this.fullName };
  }
}
