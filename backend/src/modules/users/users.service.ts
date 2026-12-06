import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { ShopMember } from '../shops/entities/shop-member.entity';
import { UserRole } from '../../common/enums/user-role.enum';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const SALT_ROUNDS = 10;
/** Var olmayan hesapta sahte karşılaştırma için geçerli bir hash (açılışta bir kez üretilir; hiçbir kullanıcı parolası değildir). */
const DUMMY_HASH = bcrypt.hashSync(`dummy-${Math.random()}-${Date.now()}`, SALT_ROUNDS);

/** Sistem sahibinin kullanıcı yönetiminde gördüğü tam görünüm (parola hash'i yok). */
export interface AdminUserView {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  telegramUserId: string | null;
  createdAt: Date;
}

export function toAdminView(u: User): AdminUserView {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone ?? null,
    role: u.role,
    isActive: u.isActive,
    telegramUserId: u.telegramUserId ?? null,
    createdAt: u.createdAt,
  };
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
  ) {}

  async create(dto: CreateUserDto): Promise<User> {
    const exists = await this.usersRepo.findOne({
      where: { email: dto.email },
    });
    if (exists) {
      throw new ConflictException('Bu e-posta zaten kayıtlı.');
    }

    const user = this.usersRepo.create({
      fullName: dto.fullName,
      email: dto.email,
      phone: dto.phone,
      role: dto.role,
      isActive: dto.isActive ?? true,
      passwordHash: await bcrypt.hash(dto.password, SALT_ROUNDS),
    });
    return this.usersRepo.save(user);
  }

  findAll(): Promise<User[]> {
    // Müşteri hesapları personel değildir: Platform › Müşteri hesapları'nda ayrıca listelenir.
    return this.usersRepo.find({ where: { kind: 'business' }, order: { fullName: 'ASC' } });
  }

  async findOne(id: string): Promise<User> {
    const user = await this.usersRepo.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Personel bulunamadı.');
    }
    return user;
  }

  /** Kimlik doğrulama için: bulunamazsa hata fırlatmaz, null döner. */
  findById(id: string): Promise<User | null> {
    return this.usersRepo.findOne({ where: { id } });
  }

  /** Telegram botu: kimliği hesabına yazılmış etkin kullanıcı. */
  findByTelegramId(telegramUserId: string): Promise<User | null> {
    return this.usersRepo.findOne({ where: { telegramUserId, isActive: true } });
  }

  /** Parolayı da içerecek şekilde getirir (yalnızca kimlik doğrulama için). */
  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.usersRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('lower(user.email) = lower(:email)', { email: email.trim() })
      .getOne();
  }

  async update(id: string, dto: UpdateUserDto): Promise<User> {
    const user = await this.findOne(id);
    const { password, ...rest } = dto;
    Object.assign(user, rest);
    if (password) {
      user.passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
      user.passwordChangedAt = new Date();
    }
    return this.usersRepo.save(user);
  }

  /** Kullanıcıyı siler; dükkân üyelikleri de kalkar (erişimi hemen biter). */
  async remove(id: string): Promise<void> {
    const user = await this.findOne(id);
    await this.usersRepo.manager.transaction(async (manager) => {
      await manager.delete(ShopMember, { userId: user.id });
      await manager.softRemove(user);
    });
  }

  static verifyPassword(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  /**
   * Var olmayan hesapta da aynı süreyi harcamak için sahte karşılaştırma: aksi hâlde "kullanıcı yok"
   * yanıtı bcrypt'siz anında döner ve yanıt süresinden hangi e-postaların kayıtlı olduğu anlaşılırdı.
   */
  static async burnPasswordCheck(plain: string): Promise<void> {
    await bcrypt.compare(plain, DUMMY_HASH);
  }
}
