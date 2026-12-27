import { IsNumber, IsPositive } from 'class-validator';

/** Alımı geri alma onayı: ekranda görülen, stoktan çıkacak toplam miktar. */
export class UndoPurchaseDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  expected: number;
}
