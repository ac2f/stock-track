import type { ProcessingJob } from '../types';
import { formatNumber } from './format';

const UNIT: Record<string, string> = { area: 'm²', length: 'm', piece: 'adet', weight: 'kg', time: 'saat' };

type JobMeasure = Pick<ProcessingJob, 'billingUnit' | 'quantityValue'> &
  Partial<Pick<ProcessingJob, 'plateId' | 'quantity' | 'widthMm' | 'heightMm' | 'lengthM' | 'durationMinutes'>>;

/**
 * İşin ölçüsü: kaç parça ve toplam ölçü ("10 adet · 0,1 m²", "4 adet × 2,5 m · 10 m", "3 adet · 90 dk").
 * Asgariyle ücretlenen işte faturalanan ölçü gerçek ölçü değildir: `billed` ile yanına yazılır, iş föyünde yazılmaz.
 */
export function jobMeasureText(job: JobMeasure, opts: { billed?: boolean } = {}): string {
  const billed = Number(job.quantityValue) || 0;
  const qty = Number(job.quantity) || 0;
  const unit = UNIT[job.billingUnit] ?? '';
  const total = (v: number) => `${formatNumber(v, 4)} ${unit}`;
  // Malzemesiz (hizmet) işte miktar zaten hizmetin birimindedir.
  if (!job.plateId || !qty) {
    return job.billingUnit === 'time' && job.durationMinutes != null ? `${formatNumber(job.durationMinutes)} dk` : total(billed);
  }
  const pieces = `${formatNumber(qty)} adet`;
  if (job.billingUnit === 'time') {
    const time = job.durationMinutes != null ? `${formatNumber(job.durationMinutes)} dk` : total(billed);
    return qty === 1 ? time : `${pieces} · ${time}`;
  }
  let real = qty;
  const parts: string[] = [];
  if (job.billingUnit === 'area') {
    const area = ((Number(job.widthMm) || 0) * (Number(job.heightMm) || 0) * qty) / 1e6;
    if (!area) return `${pieces} · ${total(billed)}`;
    real = area;
    parts.push(pieces);
  } else if (job.billingUnit === 'length' && Number(job.lengthM)) {
    real = Number(job.lengthM) * qty;
    parts.push(`${pieces} × ${formatNumber(job.lengthM, 4)} m`);
  }
  parts.push(total(real));
  if (opts.billed && billed > real * 1.005 + 0.0001) parts.push(`ücret ${total(billed)} (asgari)`);
  return parts.join(' · ');
}
