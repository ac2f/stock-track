import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateProcessingJobDto } from './update-processing-job.dto';

const errors = (promisedDate: unknown) => validateSync(plainToInstance(UpdateProcessingJobDto, { promisedDate })).length;

describe('söz verilen gün girişi', () => {
  it('gün ve boşaltma kabul edilir', () => {
    expect(errors('2028-02-29')).toBe(0);
    expect(errors(null)).toBe(0);
  });
  it('takvimde olmayan gün ve başka biçimler reddedilir (sunucu hatası olmaz)', () => {
    for (const bad of ['2026-02-30', '2027-02-29', '29.12.2026', '2026-12-29T10:00:00Z', '']) expect(errors(bad)).toBe(1);
  });
});
