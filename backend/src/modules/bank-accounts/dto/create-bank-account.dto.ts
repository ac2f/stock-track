import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateBankAccountDto {
  @IsString()
  @MinLength(2)
  bankName: string;

  @IsString()
  @MinLength(2)
  accountName: string;

  @IsString()
  @MinLength(10)
  iban: string;

  @IsOptional()
  @IsString()
  accountNumber?: string;

  @IsOptional()
  @IsString()
  branch?: string;

  @IsOptional()
  @IsString()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
