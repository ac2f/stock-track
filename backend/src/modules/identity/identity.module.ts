import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module';
import { AuthToken } from './entities/auth-token.entity';
import { UserSecurity } from './entities/user-security.entity';
import { IdentityController, PlatformSecurityController } from './identity.controller';
import { IdentityService } from './identity.service';
import { MailService } from './mail/mail.service';
import { TwoFactorService } from './two-factor.service';

/**
 * Kimlik ve hesap güvenliği: şifre sıfırlama/değiştirme, e-posta doğrulama, TOTP 2FA, yeni cihaz uyarısı,
 * e-posta gönderimi. Global: kayıt akışları doğrulama e-postasını bu servisle gönderir.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AuthToken, UserSecurity]), UsersModule],
  controllers: [IdentityController, PlatformSecurityController],
  providers: [IdentityService, TwoFactorService, MailService],
  exports: [IdentityService, TwoFactorService, MailService],
})
export class IdentityModule {}
