import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { CustomerLedgerEntry } from '../entities/customer-ledger-entry.entity';
import { sortLedger } from './customer-account.service';

const entry = (sourceType: LedgerSourceType, createdAt = '2026-12-28T10:00:00Z', occurredAt = createdAt, id = sourceType as string) =>
  ({ id, sourceType, createdAt: new Date(createdAt), occurredAt: new Date(occurredAt) }) as unknown as CustomerLedgerEntry;
const kinds = (list: CustomerLedgerEntry[]) => sortLedger(list).map((e) => e.sourceType);

describe('Cari defter sırası', () => {
  const { OPENING, SALE, PROCESSING, PAYMENT, DISCOUNT } = LedgerSourceType;

  it('aynı işlemde yazılan tahsilat ve kapatma indirimi hangi sırayla okunursa okunsun önce tahsilattır', () => {
    expect(kinds([entry(DISCOUNT), entry(PAYMENT)])).toEqual([PAYMENT, DISCOUNT]);
    expect(kinds([entry(PAYMENT), entry(DISCOUNT)])).toEqual([PAYMENT, DISCOUNT]);
  });

  it('aynı işlemde yazılan borç, tahsilattan öncedir', () => {
    expect(kinds([entry(DISCOUNT), entry(PAYMENT), entry(SALE), entry(OPENING)])).toEqual([OPENING, SALE, PAYMENT, DISCOUNT]);
  });

  it('kayıt anı ayrıysa tür sırayı değiştirmez', () => {
    expect(kinds([entry(SALE, '2026-12-28T11:00:00Z'), entry(DISCOUNT, '2026-12-28T10:00:00Z')])).toEqual([DISCOUNT, SALE]);
  });

  it('aynı işlemin satış ve iş kalemleri okundukları sırada kalır', () => {
    expect(kinds([entry(PROCESSING), entry(SALE)])).toEqual([PROCESSING, SALE]);
  });
});
