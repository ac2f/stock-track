import 'reflect-metadata';
import { validate } from 'class-validator';
import { IsAppPassword, passwordProblem } from './password-policy';

describe('parola kuralı', () => {
  it('geçerli parolalar kabul edilir', () => {
    for (const p of ['Kalem-Defter-77', 'tabela2026yazi', 'Çiçek Bahçesi 12', 'x9y8z7w6v5u4']) expect(passwordProblem(p)).toBeNull();
  });

  it('en az 10 karakter', () => {
    expect(passwordProblem('Ab1')).toMatch(/en az 10/);
    expect(passwordProblem('Abcdefgh1')).toMatch(/en az 10/);
    expect(passwordProblem('Kalemdef12')).toBeNull();
  });

  it('harf ve rakam birlikte', () => {
    expect(passwordProblem('abcdefghijkl')).toMatch(/harf ve bir rakam/);
    expect(passwordProblem('48271936504')).toMatch(/harf ve bir rakam/);
  });

  it('yaygın parolalar reddedilir (kuyruk rakamı/işaret ve büyük-küçük harf farkı dahil)', () => {
    for (const p of ['password1234', 'Password123!', 'PASSWORD12345', 'qwerty12345', 'sifre123456', 'Parola12345', 'stocktrack123', 'iloveyou1234', 'p@ssw0rd1234']) {
      expect(passwordProblem(p)).toMatch(/yaygın/);
    }
    expect(passwordProblem('1234567890a')).toMatch(/yaygın/); // rakam dizisi
    expect(passwordProblem('aaaaaaaaaa1')).toBeNull(); // tekrar yalnız saf tekrarda reddedilir
    expect(passwordProblem('aaaaaaaaaaaa')).toMatch(/harf ve bir rakam|yaygın/);
  });

  it('e-posta adresinin yerel kısmını içeremez', () => {
    expect(passwordProblem('mehmetusta-2026', { email: 'mehmetusta@firma.com' })).toMatch(/e-posta/);
    expect(passwordProblem('Zeytin-Dag-2026', { email: 'mehmetusta@firma.com' })).toBeNull();
  });

  it('bcrypt sınırı: 72 bayttan uzun reddedilir', () => {
    expect(passwordProblem('a1' + 'x'.repeat(71))).toMatch(/72/);
    expect(passwordProblem('a1' + 'x'.repeat(70))).toBeNull();
  });

  it('metin olmayan değer reddedilir', () => {
    expect(passwordProblem(undefined)).not.toBeNull();
    expect(passwordProblem(1234567890123)).not.toBeNull();
  });

  it('DTO dekoratörü aynı kuralı uygular', async () => {
    class Dto {
      @IsAppPassword()
      password!: string;
    }
    const bad = Object.assign(new Dto(), { password: 'kisa1' });
    const errs = await validate(bad);
    expect(Object.values(errs[0].constraints ?? {})[0]).toMatch(/en az 10/);
    expect(await validate(Object.assign(new Dto(), { password: 'Kalem-Defter-77' }))).toHaveLength(0);
  });
});
