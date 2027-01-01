import { OwnerSettlementType, SaleStockSource } from '../../common/enums/sale-source.enum';
import { QuoteLineKind } from '../../common/enums/quote-status.enum';
import type { QuoteItemDto } from './dto/create-quote.dto';
import { assertUntrackedOwner } from './untracked-owner';

const line = (p: Partial<QuoteItemDto> = {}) =>
  ({
    lineKind: QuoteLineKind.SALE,
    itemName: 'Pleksi',
    quantity: 1,
    unitPrice: 100,
    stockSource: SaleStockSource.THIRD_PARTY_UNTRACKED,
    ownerSettlement: OwnerSettlementType.COMMISSION_PERCENT,
    commissionPercent: 20,
    ...p,
  }) as QuoteItemDto;
const check = (items: QuoteItemDto[], ownerCustomerId?: string) => () => assertUntrackedOwner({ buyerCustomerId: 'x', ownerCustomerId, items });

describe('müşterinin stokta kayıtlı olmayan malı', () => {
  it('sahip ve pay yazılıysa geçer; başka kalemlere karışmaz', () => {
    expect(check([line()], 'y')).not.toThrow();
    expect(check([line({ ownerSettlement: OwnerSettlementType.MANUAL_AMOUNT, commissionPercent: undefined, ownerAmount: 0 })], 'y')).not.toThrow();
    expect(check([line({ stockSource: undefined, ownerSettlement: undefined, commissionPercent: undefined })])).not.toThrow();
    expect(check([line({ plateId: 'p', commissionPercent: undefined })])).not.toThrow();
  });

  it('sahipsiz, alıcının kendi malı ve paysız kalem reddedilir', () => {
    expect(check([line()])).toThrow('malın sahibini seçin');
    expect(check([line()], 'x')).toThrow('alıcısı olamaz');
    expect(check([line({ commissionPercent: undefined })], 'y')).toThrow('işletme payını');
    expect(check([line({ ownerSettlement: OwnerSettlementType.MANUAL_AMOUNT })], 'y')).toThrow('işletme payını');
    expect(check([line({ lineKind: QuoteLineKind.PROCESSING })], 'y')).toThrow('yalnız satış kaleminde');
  });
});
