import { describe, expect, it } from 'vitest';
import { fitContain, LOGO_SIZE } from './logoCanvas';

describe('fitContain', () => {
  it('kare kaynak tüm tuvali doldurur', () => {
    expect(fitContain(100, 100)).toEqual({ x: 0, y: 0, w: LOGO_SIZE, h: LOGO_SIZE });
  });
  it('yatay kaynak oranı korur ve dikey ortalar', () => {
    expect(fitContain(1024, 512)).toEqual({ x: 0, y: 128, w: 512, h: 256 });
  });
  it('dikey kaynak oranı korur ve yatay ortalar', () => {
    expect(fitContain(256, 1024)).toEqual({ x: 192, y: 0, w: 128, h: 512 });
  });
  it('küçük kaynak büyütülerek sığdırılır', () => {
    const r = fitContain(64, 32);
    expect(r.w).toBe(512);
    expect(r.h).toBe(256);
  });
  it('geçersiz boyutta güvenli varsayılan döner', () => {
    expect(fitContain(0, 0)).toEqual({ x: 0, y: 0, w: LOGO_SIZE, h: LOGO_SIZE });
  });
});
