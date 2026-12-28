import { describe, expect, it } from 'vitest';
import { loginPath, safeNext } from './returnPath';

describe('girişten sonra dönülecek sayfa', () => {
  it('okutulan etiketin sayfası korunur', () => {
    const to = loginPath('/plates?search=PLK-000012');
    expect(safeNext(new URLSearchParams(to.split('?')[1]).get('next'))).toBe('/plates?search=PLK-000012');
  });
  it('başka siteye ya da giriş sayfasına dönülmez', () => {
    for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', '/\t/evil.example', 'javascript:alert(1)', '/login', '/login?next=/x', '', null])
      expect(safeNext(bad)).toBeNull();
    expect(loginPath('/')).toBe('/login');
  });
});
