import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { getMetadataStorage } from 'class-validator';

/** Kendi sınırı yazılmamış metinlerin en uzunu: kısa alanlar (ad, kod, marka) ve açıklama/adres. */
const SHORT_MAX = 500;
const LONG_MAX = 10_000;
/** Serbest JSON alanları (kalem özellikleri vb.). */
const JSON_MAX = 20_000;

const LONG_KEY = /(note|notes|description|address|reason|body|message)$/i;
/** Boşluk anlam taşır: kırpılmaz. Uzunluğu yine sınırlanır (çok uzun parola özetleme süresini uzatır). */
const SECRET_KEY = /password|parola/i;
/** Dosya içeriği taşıyan ya da kendi denetimi olan alanlar. */
const EXEMPT_KEY = /^(csv|definition|permissions)$/;

const LABELS: Record<string, string> = {
  name: 'Ad',
  fullName: 'Ad soyad',
  title: 'Başlık',
  code: 'Kod',
  bankName: 'Banka adı',
  accountName: 'Hesap sahibi',
  plateNumber: 'Plaka',
  categoryName: 'Malzeme türü',
};
const label = (key: string): string => LABELS[key] ?? `"${key}" alanı`;

interface Rules {
  text: boolean;
  min: number;
  capped: boolean;
  json: boolean;
}
const cache = new WeakMap<object, Map<string, Rules>>();

function rulesOf(ctor: new () => unknown): Map<string, Rules> {
  const hit = cache.get(ctor);
  if (hit) return hit;
  const out = new Map<string, Rules>();
  for (const m of getMetadataStorage().getTargetValidationMetadatas(ctor, '', false, false)) {
    // "each" kuralları dizinin öğeleri içindir.
    if (m.each) continue;
    const r = out.get(m.propertyName) ?? { text: false, min: 0, capped: false, json: false };
    const name = m.name ?? '';
    if (name === 'isString') r.text = true;
    if (name === 'isObject') r.json = true;
    if (name === 'minLength' || name === 'isLength') r.min = Math.max(r.min, Number(m.constraints?.[0]) || 0);
    if (name === 'maxLength' || (name === 'isLength' && m.constraints?.[1] != null)) r.capped = true;
    out.set(m.propertyName, r);
  }
  cache.set(ctor, out);
  return out;
}

/**
 * Arayüzün engellediği ama doğrudan istekle geçebilen girişler, bütün uçlarda tek yerden:
 *  - yalnız boşluktan oluşan zorunlu ad/kod (en az 2 harf kuralını üç boşluk geçiyordu),
 *  - sınırı yazılmamış metinlere yüz binlerce karakter ve serbest JSON alanlarına büyük nesneler.
 * ValidationPipe'tan SONRA çalışır: gövde DTO sınıfına çevrilmiştir, kurallar o sınıfın tanımından okunur.
 */
@Injectable()
export class InputGuardPipe implements PipeTransform {
  transform(value: unknown, meta: ArgumentMetadata): unknown {
    if (meta.type === 'body') guardInput(value);
    return value;
  }
}

export function guardInput(value: unknown, depth = 0): void {
  if (depth > 16 || value === null || typeof value !== 'object' || Buffer.isBuffer(value)) return;
  if (Array.isArray(value)) {
    for (const v of value) guardInput(v, depth + 1);
    return;
  }
  const ctor = value.constructor as new () => unknown;
  if (!ctor || (ctor as unknown) === Object || (value as object) instanceof Date) return;
  const obj = value as Record<string, unknown>;
  const rules = rulesOf(ctor);
  for (const [key, v] of Object.entries(obj)) {
    const r = rules.get(key);
    if (typeof v === 'string') {
      if (!r?.text || EXEMPT_KEY.test(key)) continue;
      const max = LONG_KEY.test(key) ? LONG_MAX : SHORT_MAX;
      if (!r.capped && v.length > max) {
        throw new BadRequestException(`${label(key)} çok uzun (en çok ${max.toLocaleString('tr-TR')} karakter).`);
      }
      if (SECRET_KEY.test(key)) continue;
      const trimmed = v.trim();
      if (r.min > 0) {
        if (!trimmed) throw new BadRequestException(`${label(key)} boş bırakılamaz.`);
        if (trimmed.length < r.min) throw new BadRequestException(`${label(key)} en az ${r.min} karakter olmalı.`);
        obj[key] = trimmed;
      } else if (v && !trimmed) {
        obj[key] = '';
      }
    } else if (r?.json && v && typeof v === 'object' && !EXEMPT_KEY.test(key)) {
      if (JSON.stringify(v).length > JSON_MAX) throw new BadRequestException(`${label(key)} çok büyük.`);
    } else {
      guardInput(v, depth + 1);
    }
  }
}
