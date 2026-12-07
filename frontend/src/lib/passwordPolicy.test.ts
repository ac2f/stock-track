import { describe, expect, it } from 'vitest';
import { groupSecret, looksLikeRecoveryCode, passwordChecks, passwordProblem } from './passwordPolicy';

describe('parola kuralı (arayüz)', () => {
  it('uzunluk, harf ve rakam denetlenir', () => {
    expect(passwordProblem('kisa1')).toMatch(/en az 10/);
    expect(passwordProblem('sadeceharfler')).toMatch(/harf ve bir rakam/);
    expect(passwordProblem('12345678901')).toMatch(/harf ve bir rakam/);
    expect(passwordProblem('Zeytin-Dag-2026')).toBeNull();
  });
  it('Türkçe harf harf sayılır; kod noktası sayılır (emoji tek karakter)', () => {
    expect(passwordChecks('çğışöü12345').letter).toBe(true);
    expect(passwordChecks('çğışöü1234').length).toBe(true);
  });
  it('gizli anahtar dörtlü gruplanır', () => {
    expect(groupSecret('ABCDEFGHIJKLMNOP')).toBe('ABCD EFGH IJKL MNOP');
    expect(groupSecret('ABCD EFGH')).toBe('ABCD EFGH');
  });
  it('kurtarma kodu ile uygulama kodu ayırt edilir', () => {
    expect(looksLikeRecoveryCode('abcde-fghjk')).toBe(true);
    expect(looksLikeRecoveryCode('ABCDEFGHJK')).toBe(true);
    expect(looksLikeRecoveryCode('123456')).toBe(false);
  });
});
