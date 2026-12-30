import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

const jwtCfg = { accessSecret: 'a', refreshSecret: 'b', accessExpiresIn: '15m', refreshExpiresIn: '7d' };
const user = { id: 'u1', isActive: true, email: 'a@b', role: 'user', fullName: 'A' };

const service = (touch: () => Promise<boolean>) =>
  new AuthService(
    { findOne: () => Promise.resolve(user) } as never,
    new JwtService({}),
    { get: () => jwtCfg } as never,
    {} as never,
    { touch } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
const token = (expiresIn = '7d') => new JwtService({}).sign({ sub: 'u1', sid: 's1' }, { secret: 'b', expiresIn: expiresIn as never });

describe('oturum yenileme', () => {
  it('geçerli belge yenilenir', async () => {
    expect((await service(() => Promise.resolve(true)).refresh(token())).accessToken).toBeTruthy();
  });
  it('kapatılmış oturum, süresi geçmiş ya da bozuk belge 401', async () => {
    await expect(service(() => Promise.resolve(false)).refresh(token())).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service(() => Promise.resolve(true)).refresh(token('-1s'))).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service(() => Promise.resolve(true)).refresh('bozuk')).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('veritabanı kesintisi 401 olmaz: cihaz oturumunu silmesin', async () => {
    const down = new Error('Connection terminated');
    await expect(service(() => Promise.reject(down)).refresh(token())).rejects.toBe(down);
  });
});
