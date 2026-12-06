import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LoginThrottle } from './login-throttle';

@Module({
  imports: [
    UsersModule,
    PassportModule,
    // Secret'lar imzalama anında runtime'da geçildiği için burada register yeterli.
    JwtModule.register({}),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, LoginThrottle],
  exports: [AuthService],
})
export class AuthModule {}
