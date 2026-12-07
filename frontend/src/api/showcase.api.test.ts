import { describe, expect, it } from 'vitest';
import { defaultHours, hoursSummary, reviewTextProblem, safeWebUrl, shopPath, slugProblem, stars } from './showcase.api';

describe('vitrin yardımcıları', () => {
  it('çalışma saatleri özeti ardışık günleri birleştirir', () => {
    expect(hoursSummary(defaultHours())).toBe('Pzt-Cum 09:00-18:00 · Cmt 09:00-14:00 · Paz kapalı');
    expect(hoursSummary(null)).toBe('');
    expect(hoursSummary([])).toBe('');
  });

  it('yorum metni uzunluk denetimi', () => {
    expect(reviewTextProblem('  a ')).toMatch(/en az/);
    expect(reviewTextProblem('çok güzel iş')).toBeNull();
    expect(reviewTextProblem('x'.repeat(1001))).toMatch(/en çok/);
  });

  it('kısa ad denetimi', () => {
    expect(slugProblem('oz-tabela')).toBeNull();
    expect(slugProblem('ab')).toMatch(/3-60/);
    expect(slugProblem('Oz Tabela')).toMatch(/küçük harf/);
    expect(slugProblem('-oz')).toMatch(/tire/);
  });

  it('web adresi yalnız http/https olur; tehlikeli şemalar reddedilir', () => {
    expect(safeWebUrl('ornek.com')).toBe('https://ornek.com/');
    expect(safeWebUrl('http://ornek.com/a')).toBe('http://ornek.com/a');
    expect(safeWebUrl('javascript:alert(1)')).toBeNull();
    expect(safeWebUrl('data:text/html,x')).toBeNull();
    expect(safeWebUrl('')).toBeNull();
    expect(safeWebUrl(null)).toBeNull();
  });

  it('yıldız dizgesi ve profil yolu', () => {
    expect(stars(4)).toBe('★★★★☆');
    expect(stars(9)).toBe('★★★★★');
    expect(stars(-1)).toBe('☆☆☆☆☆');
    expect(shopPath('oz-tabela')).toBe('/i/oz-tabela');
  });
});
