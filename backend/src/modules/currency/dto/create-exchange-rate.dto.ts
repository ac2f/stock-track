import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Length,
} from 'class-validator';

export class CreateExchangeRateDto {
  @IsString()
  @Length(3, 3)
  quoteCurrency: string; // ör. USD, EUR

  @IsNumber()
  @IsPositive({ message: 'Kur sıfırdan büyük olmalı.' })
  rate: number; // 1 quote = rate × base

  @IsOptional()
  @IsString()
  @Length(3, 3)
  baseCurrency?: string; // verilmezse sistem baz para birimi

  @IsOptional()
  @IsDateString()
  asOf?: string;
}
