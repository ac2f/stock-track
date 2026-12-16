import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';

/** Artık eşleştirme sorgusu: parça ebadı + kaynak kalem ya da ürün türü. */
export class OffcutMatchQueryDto {
  @IsOptional()
  @IsUUID()
  plateId?: string;

  @IsOptional()
  @IsUUID()
  templateId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100000)
  widthMm: number;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100000)
  heightMm: number;
}
