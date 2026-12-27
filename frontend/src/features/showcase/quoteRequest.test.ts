import { describe, expect, it } from 'vitest';
import { requestProblem } from './QuoteRequestForm';

describe('vitrinden teklif isteği formu', () => {
  const ok = { name: 'Ayşe', phone: '0532 111 22 33', accepted: true, quantity: 12 };
  it('eksiği tek tek söyler', () => {
    expect(requestProblem(ok)).toBeNull();
    expect(requestProblem({ ...ok, quantity: 0 })).toContain('miktar');
    expect(requestProblem({ ...ok, quantity: NaN })).toContain('miktar');
    expect(requestProblem({ ...ok, name: ' ' })).toContain('Adınızı');
    expect(requestProblem({ ...ok, phone: '111 22 33' })).toContain('alan kodu');
    expect(requestProblem({ ...ok, accepted: false })).toContain('işaretleyin');
  });
});
