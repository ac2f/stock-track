import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtConfig } from '../../../config/configuration';
import { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { UsersService } from '../../users/users.service';
import { CacheGroup, GLOBAL_SCOPE } from '../../../common/cache/cache.groups';
import { CacheService } from '../../../common/cache/cache.service';
import { ShopContext } from '../../../common/shop/shop-context';
import { SessionsService } from '../../licensing/sessions.service';

export interface JwtPayload {
  sub: string; // user id
  email: string;
  role: string;
  fullName: string;
  /** Verilme zamanı (sn); jsonwebtoken kendiliğinden ekler. Parola değişikliğinden öncekileri reddetmek için. */
  iat?: number;
  /** Oturum (cihaz) kaydının kimliği: kayıt kapatılınca belge geçersizdir. */
  sid?: string;
}

/** Bu süreç açılmadan önce verilmiş (oturum kimliği olmayan, yükseltme öncesi) belgeler için sınır (sn). */
const LEGACY_CUTOFF_SEC = Math.floor(Date.now() / 1000);

/**
 * Oturum kimliği (`sid`) olmayan access token kabul edilir mi? Yalnız iki durumda: merkezin yerel sunucu
 * işlemini yeniden oynatırken kendi ürettiği kısa ömürlü iç belge (gizli başlıkla doğrulanmış istek) ve
 * bu sürüm açılmadan önce verilmiş eski belgeler (en çok access token ömrü kadar). Başka yoldan sid'siz
 * belge üretilmez; böylece iptal edilen oturum açık kapı bırakmaz.
 */
export function acceptsSessionlessToken(iat: number | undefined, replay: boolean, cutoffSec = LEGACY_CUTOFF_SEC): boolean {
  if (replay) return true;
  return typeof iat === 'number' && iat < cutoffSec;
}

/** Token, parola değişikliğinden ÖNCE mi verilmiş? (saniye hassasiyeti: aynı saniyedeki yeni oturum etkilenmez) */
export function issuedBeforePasswordChange(iat: number | undefined, passwordChangedAtMs: number): boolean {
  if (!passwordChangedAtMs) return false;
  return (iat ?? 0) < Math.floor(passwordChangedAtMs / 1000);
}

/**
 * Access token doğrulama stratejisi. Token geçerliyse kullanıcının hâlâ var ve
 * aktif olduğu doğrulanır; kimlik (rol/ad) güncel haliyle DB'den alınır.
 *
 * NOT: Eskiden token tümüyle "stateless" kabul ediliyordu (DB'ye bakılmazdı).
 * Ancak DB yeniden seed'lenip kullanıcı UUID'leri değişince, tarayıcıda kalan
 * eski token imza/süre olarak geçerli görünüp `sub` artık olmayan bir kullanıcıyı
 * işaret edebiliyordu. Bu, satış gibi `sold_by_id` FK'sine yazan akışlarda
 * kafa karıştırıcı 500 (foreign key) hatasına yol açıyordu. Artık token sahibi
 * DB'de doğrulanır; bulunamaz/pasifse 401 döner ve istemci yeniden giriş yapar.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly cache: CacheService,
    private readonly sessions: SessionsService,
  ) {
    const jwt = configService.get<JwtConfig>('jwt')!;
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwt.accessSecret,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (!payload?.sub) {
      throw new UnauthorizedException('Geçersiz token.');
    }
    // Her istekte kullanıcıyı veritabanından okumak yerine önbellekten: kullanıcı
    // kaydına yazılınca (pasife alma, rol, ad) grup kendiliğinden silinir.
    const user = await this.cache.wrap(GLOBAL_SCOPE, CacheGroup.USERS, `jwt:${payload.sub}`, 300, async () => {
      const row = await this.usersService.findById(payload.sub);
      return row
        ? {
            id: row.id,
            email: row.email,
            role: row.role,
            fullName: row.fullName,
            kind: row.kind ?? 'business',
            isActive: row.isActive,
            pwdAt: row.passwordChangedAt ? new Date(row.passwordChangedAt).getTime() : 0,
          }
        : null;
    });
    if (!user || !user.isActive || issuedBeforePasswordChange(payload.iat, user.pwdAt ?? 0)) {
      throw new UnauthorizedException(
        'Oturum geçersiz. Lütfen yeniden giriş yapın.',
      );
    }
    // Oturum (cihaz) kapatıldıysa belge süresi dolmadan da reddedilir (30 sn önbellekli; kapatınca silinir).
    if (payload.sid) {
      if (!(await this.sessions.isLive(payload.sid, user.id))) {
        throw new UnauthorizedException('Bu cihazın oturumu kapatıldı. Lütfen yeniden giriş yapın.');
      }
    } else if (!acceptsSessionlessToken(payload.iat, !!ShopContext.current()?.sync?.replay)) {
      throw new UnauthorizedException('Oturum geçersiz. Lütfen yeniden giriş yapın.');
    }
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      sessionId: payload.sid,
      // Tür jetondan değil veritabanından okunur: jeton biçimi değişmez, tür sonradan değiştirilemez.
      kind: user.kind === 'customer' ? 'customer' : 'business',
    };
  }
}
