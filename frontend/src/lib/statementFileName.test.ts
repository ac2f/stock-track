import { describe, expect, it } from 'vitest';
import { statementFileName } from './statementFileName';

const now = new Date(2026, 11, 16, 14, 35);

describe('statementFileName', () => {
  it('iki uçlu aralık: yalnız tarihler', () => {
    expect(statementFileName({ slug: 'ali', from: '2026-11-01', to: '2026-11-30', ext: 'pdf', now })).toBe(
      'ekstre-ali_01.11.2026-30.11.2026.pdf',
    );
  });
  it('yalnız başlangıç: başlangıç + bugün saatli', () => {
    expect(statementFileName({ slug: 'ali', from: '2026-11-01', ext: 'csv', now })).toBe(
      'ekstre-ali_01.11.2026-16.12.2026_14.35.csv',
    );
  });
  it('son borç kapatmadan bugüne', () => {
    const settled = new Date(2026, 10, 12, 9, 10).toISOString();
    expect(statementFileName({ slug: 'ali', lastSettledAt: settled, firstEntryAt: '2026-01-01', ext: 'pdf', now })).toBe(
      'ekstre-ali_12.11.2026-16.12.2026_14.35.pdf',
    );
  });
  it('tümü: ilk hareketten; hareket yoksa yalnız bugün', () => {
    expect(statementFileName({ slug: 'ali', firstEntryAt: '2026-02-03', ext: 'pdf', now })).toBe(
      'ekstre-ali_03.02.2026-16.12.2026_14.35.pdf',
    );
    expect(statementFileName({ slug: 'ali', ext: 'pdf', now })).toBe('ekstre-ali_16.12.2026_14.35.pdf');
  });
});
