import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { DOC_DETAILS, DocDetail } from '../../../common/utils/doc-detail';

/** Arayüz görünüm tercihleri. */
export class UpdateDisplayDto {
  /**
   * Cari ekstresinde "Geri al" düğmeleri görünsün mü?
   * Kapalıyken yalnızca düğmeler gizlenir — yetki kuralları değişmez.
   */
  @IsOptional()
  @IsBoolean()
  showLedgerUndo?: boolean;

  /** Ekstre ve özet belgelerde ayrıntı. */
  @IsOptional()
  @IsIn(DOC_DETAILS)
  statementDetail?: DocDetail;

  /** Müşteriye giden teklifte ayrıntı. */
  @IsOptional()
  @IsIn(DOC_DETAILS)
  quoteDetail?: DocDetail;
}
