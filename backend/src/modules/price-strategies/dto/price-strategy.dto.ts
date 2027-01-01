import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';

export class CreatePriceStrategyDto {
  @IsString()
  @MinLength(2, { message: 'Strateji adı en az 2 karakter olmalı.' })
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  /** Sabitler, girdiler, adımlar ve gün sayısı; içeriği strategy-definition.ts denetler (yabancı alan atılır). */
  @IsObject()
  definition: Record<string, unknown>;
}

export class UpdatePriceStrategyDto extends PartialType(CreatePriceStrategyDto) {
  /** Ekranda görülen hâl: bu arada başkası kaydettiyse 409. */
  @IsOptional()
  @IsInt()
  revision?: number;
}

/** Kaydetmeden deneme: bütün girdilerin değeri elle yazılır. */
export class TestPriceStrategyDto {
  @IsObject()
  definition: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  values?: Record<string, unknown>;
}

export class StrategyCodeDto {
  @IsString()
  @Matches(/^\s*(FS[-\s]?)?[A-Za-z0-9]{8}\s*$/i, { message: 'Kimlik numarası FS-XXXXXXXX biçiminde olmalı.' })
  code: string;
}

/** Hesaba giren teklif kalemi (form hâli). */
export class StrategyLineDto {
  @IsOptional()
  @IsEnum(MeasurementType)
  billingUnit?: MeasurementType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  quantity?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  widthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  heightMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  lengthMeters?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  durationMinutes?: number;

  @IsOptional()
  @IsUUID()
  plateId?: string;

  /** Henüz stokta olmayan malzemenin ürün türü. */
  @IsOptional()
  @IsUUID()
  templateId?: string;
}

export class CalculateStrategyDto {
  @IsUUID()
  customerId: string;

  @ValidateNested()
  @Type(() => StrategyLineDto)
  line: StrategyLineDto;

  @IsOptional()
  @IsObject()
  values?: Record<string, unknown>;

  /** Teklifin birimi: strateji ₺ ile hesaplar, sonuç bugünkü kurla bu birime çevrilir. */
  @IsOptional()
  @IsCurrency()
  currency?: string;
}

/**
 * Teklif kaleminde strateji. Yeni hesapta `strategyId` + girilen değerler + ekranda görülen fiyat; daha önce
 * hesaplanmış kalem değişmeden taşınıyorsa (teklif düzenleme, kopyalama) yalnız `keepItemId`.
 */
export class QuoteItemStrategyDto {
  @IsOptional()
  @IsUUID()
  strategyId?: string;

  @IsOptional()
  @IsObject()
  values?: Record<string, unknown>;

  /** Hesaplanıp ekranda gösterilen fiyat. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsUUID()
  keepItemId?: string;

  /** `keepItemId` ile birlikte: kalem bu arada yeniden yazıldıysa (sıradaki ikinci düzenleme) kimlik numarasından bulunur. */
  @IsOptional()
  @IsString()
  @MaxLength(16)
  code?: string;
}
