import { describe, expect, it } from 'vitest';
import { keyBytes, pushSupport } from './push';

const env = { secure: true, sw: true, push: true, ios: false, standalone: false };

describe('telefon bildirimi desteği', () => {
  it('iPhone tarayıcısında önce ana ekrana eklenmesi istenir, eklenince çalışır', () => {
    expect(pushSupport({ ...env, ios: true, push: false })).toBe('ios-install');
    expect(pushSupport({ ...env, ios: true, standalone: true })).toBe('ok');
  });
  it('https yoksa ve tarayıcı desteklemiyorsa ayrı söylenir', () => {
    expect(pushSupport({ ...env, secure: false })).toBe('insecure');
    expect(pushSupport({ ...env, push: false })).toBe('none');
    expect(pushSupport(env)).toBe('ok');
  });
  it('anahtar base64url çözülür', () => {
    expect([...keyBytes('-_8')]).toEqual([251, 255]);
  });
});
