import { IsString, Matches, MaxLength } from 'class-validator';

const WORK = '[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}:\\d{1,6}(\\.\\d{1,2})?';

export class SuggestedDayQueryDto {
  /** Makine başına eklenecek dakika: `makineKimliği:90,makineKimliği:30`. Süre bilinmiyorsa 0. */
  @IsString()
  @MaxLength(4000)
  @Matches(new RegExp(`^${WORK}(,${WORK})*$`), { message: 'work: makineKimliği:dakika biçiminde olmalı.' })
  work: string;
}
