import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { LedgerEntryType } from '../../../common/enums/ledger-entry-type.enum';

/**
 * Cariye elle (geçmiş tarihli) borç/alacak hareketi ekleme.
 *  - debit  → borç artışı (müşteri bize borçlanır)
 *  - credit → borç azalışı (alacak / iade)
 * occurredAt verilmezse bugün. Ekstre bu tarihe göre kronolojik gösterilir.
 */
export class CreateLedgerEntryDto {
  @IsEnum(LedgerEntryType)
  entryType: LedgerEntryType;

  @IsNumber()
  @Min(0.01)
  amount: number;

  /** Hareketin birimi; verilmezse TRY. */
  @IsOptional()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @IsOptional()
  @IsString()
  description?: string;
}
