import { BadRequestException } from '@nestjs/common';
import { OwnerSettlementType, SaleStockSource } from '../../common/enums/sale-source.enum';
import type { CreateQuoteDto } from './dto/create-quote.dto';

/**
 * Müşterinin stokta kayıtlı olmayan malı (stoksuz kalem): sahibi, payın nasıl hesaplanacağı ve değeri baştan yazılmış
 * olmalı; eksikse teklif satışa dönüşürken değil kaydedilirken söylenir.
 */
export function assertUntrackedOwner(dto: Pick<CreateQuoteDto, 'buyerCustomerId' | 'ownerCustomerId' | 'items'>): void {
  const lines = dto.items.filter((i) => !i.plateId && i.stockSource === SaleStockSource.THIRD_PARTY_UNTRACKED);
  if (!lines.length) return;
  if (lines.some((i) => i.lineKind !== 'sale')) throw new BadRequestException('Müşterinin malı yalnız satış kaleminde satılabilir.');
  if (!dto.ownerCustomerId) throw new BadRequestException('Müşterinin malı olan kalemde malın sahibini seçin.');
  if (dto.ownerCustomerId === dto.buyerCustomerId) throw new BadRequestException('Malın sahibi teklifin alıcısı olamaz; başka müşteri seçin.');
  for (const i of lines) {
    const ok =
      i.ownerSettlement === OwnerSettlementType.COMMISSION_PERCENT
        ? i.commissionPercent != null
        : i.ownerSettlement === OwnerSettlementType.MANUAL_AMOUNT && i.ownerAmount != null;
    if (!ok) throw new BadRequestException('Müşterinin malı olan kalemde işletme payını (%) ya da sahibine verilecek tutarı yazın.');
  }
}
