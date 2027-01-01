import { reportAmountSql, reportDivisorSql, reportLedgerSql } from './rate-sql';

const SHOP = '0f8fad5b-d9cb-469f-a165-70867728950e';
const x = { currency: 'currency', amount: 'total', base: 'base_total', at: 'created_at' };

describe('rapor birimi SQL', () => {
  it('hesap biriminde sorgu eskisiyle aynıdır', () => {
    expect(reportAmountSql('TRY', x, SHOP)).toBe('base_total');
    expect(reportDivisorSql('TRY', 'now()', SHOP)).toBe('1');
  });

  it('başka birimde o birimdeki kayıt kendi tutarıyla, öbürü işlem günü kuruyla', () => {
    const sql = reportAmountSql('USD', x, SHOP);
    expect(sql).toContain("WHEN currency = 'USD' THEN total ELSE (base_total) /");
    expect(sql).toContain('r.as_of <= created_at');
  });

  it('SQL içine yalnız geçerli birim ve kimlik girer', () => {
    expect(() => reportAmountSql("US'", x, SHOP)).toThrow();
    expect(() => reportLedgerSql('USD', x, "x' OR 1=1")).toThrow();
  });
});
