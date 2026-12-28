import {
  checkTypes,
  evaluate,
  FORMULA_MAX_LENGTH,
  FormulaError,
  FormulaType,
  FormulaValue,
  foldName,
  KnownName,
  Node,
  parseFormula,
  RESERVED_WORDS,
  usedNames,
} from './formula';

export interface StrategyConstant {
  name: string;
  value: number;
  unit?: string | null;
  note?: string | null;
}

export type ManualInputType = 'number' | 'select' | 'bool';

/** Strateji sahibinin tanımladığı, teklif hazırlanırken sorulan girdi. */
export interface StrategyInput {
  name: string;
  type: ManualInputType;
  unit?: string | null;
  options?: string[];
  default?: number | string | boolean | null;
  required: boolean;
}

export interface StrategyStep {
  name: string;
  formula: string;
}

/** Stratejinin tamamı: paylaşımda ve teklifteki kopyada yalnız bu alanlar taşınır. */
export interface StrategyDefinition {
  /** Müşterinin geçmiş işlerine bakılacak gün sayısı. */
  days: number;
  constants: StrategyConstant[];
  inputs: StrategyInput[];
  steps: StrategyStep[];
}

export type SystemKey = 'm2' | 'en' | 'boy' | 'adet' | 'kalinlik' | 'malzeme' | 'metre' | 'dakika' | 'is sayisi' | 'ciro';

/** Sistemden gelen girdiler: formülde `name` (ya da `alias`) ile yazılır. */
export const SYSTEM_INPUTS: readonly { key: SystemKey; name: string; alias?: string; label: string; unit: string | null; type: FormulaType }[] = [
  { key: 'm2', name: 'm²', alias: 'm²', label: 'Toplam alan (adet dahil)', unit: 'm²', type: 'number' },
  { key: 'en', name: 'en', label: 'En', unit: 'mm', type: 'number' },
  { key: 'boy', name: 'boy', label: 'Boy', unit: 'mm', type: 'number' },
  { key: 'adet', name: 'adet', label: 'Adet', unit: null, type: 'number' },
  { key: 'kalinlik', name: 'kalınlık', label: 'Malzeme kalınlığı', unit: 'mm', type: 'number' },
  { key: 'malzeme', name: 'malzeme', label: 'Malzeme türü', unit: null, type: 'text' },
  { key: 'metre', name: 'metre', alias: 'kesim metresi', label: 'Kesim metresi', unit: 'm', type: 'number' },
  { key: 'dakika', name: 'dakika', alias: 'makine suresi', label: 'Makine süresi', unit: 'dk', type: 'number' },
  { key: 'is sayisi', name: 'iş sayısı', label: 'Müşterinin işleme işi sayısı', unit: 'iş', type: 'number' },
  { key: 'ciro', name: 'ciro', label: 'Müşterinin işleme cirosu', unit: 'TL', type: 'number' },
];

export const MAX_CONSTANTS = 60;
export const MAX_INPUTS = 30;
export const MAX_STEPS = 60;
export const MAX_DAYS = 3650;
export const NAME_MAX = 40;
/** Teklif kalemi tutarının üst sınırı. */
const MAX_PRICE = 99_999_999_999;

export interface StrategyProblem {
  /** Hatanın bulunduğu bölüm ve sırası (0'dan). */
  where: 'definition' | 'constant' | 'input' | 'step';
  index: number | null;
  message: string;
}

interface Compiled {
  def: StrategyDefinition;
  steps: { key: string; name: string; node: Node }[];
  /** Formüllerde gerçekten geçen sistem ve elle girilen girdiler. */
  system: (typeof SYSTEM_INPUTS)[number][];
  manual: { key: string; input: StrategyInput }[];
}

const NAME_RE = /^[\p{L}][\p{L}\p{Nd}_ ]*$/u;
const INPUT_TYPE: Record<ManualInputType, FormulaType> = { number: 'number', select: 'text', bool: 'bool' };

/** Adları, sabitleri, girdileri ve bütün formülleri denetler; hatasızsa hesaba hazır hâli döner. */
export function compileStrategy(def: StrategyDefinition): { ok: true; compiled: Compiled } | { ok: false; problems: StrategyProblem[] } {
  const problems: StrategyProblem[] = [];
  const names = new Map<string, KnownName>();
  const taken = new Map<string, string>();
  for (const s of SYSTEM_INPUTS) {
    for (const k of [s.key, s.alias]) {
      if (!k) continue;
      names.set(k, { label: s.name, type: s.type });
      taken.set(k, 'sistemden gelen bir girdinin adı');
    }
  }
  const claim = (where: StrategyProblem['where'], index: number, raw: string, what: string): string | null => {
    const add = (message: string) => {
      problems.push({ where, index, message });
      return null;
    };
    const name = raw.trim();
    if (!name) return add('Ad boş.');
    if (name.length > NAME_MAX) return add(`Ad en çok ${NAME_MAX} karakter olabilir.`);
    if (!NAME_RE.test(name)) return add(`“${name}” ad olarak kullanılamaz: harfle başlasın, yalnız harf, rakam, boşluk ve alt çizgi içersin.`);
    const key = foldName(name);
    if (key.split(' ').some((w) => w === 've' || w === 'veya') || RESERVED_WORDS.has(key)) return add(`“${name}” formül sözcüğü olduğu için ad olarak kullanılamaz.`);
    if (taken.has(key)) return add(`“${name}” adı zaten ${taken.get(key)}.`);
    taken.set(key, what);
    return key;
  };

  if (!Number.isInteger(def.days) || def.days < 1 || def.days > MAX_DAYS) {
    problems.push({ where: 'definition', index: null, message: `Gün sayısı 1 ile ${MAX_DAYS} arasında tam sayı olmalı.` });
  }
  if (def.constants.length > MAX_CONSTANTS) problems.push({ where: 'definition', index: null, message: `En çok ${MAX_CONSTANTS} sabit tanımlanabilir.` });
  if (def.inputs.length > MAX_INPUTS) problems.push({ where: 'definition', index: null, message: `En çok ${MAX_INPUTS} girdi tanımlanabilir.` });
  if (def.steps.length > MAX_STEPS) problems.push({ where: 'definition', index: null, message: `En çok ${MAX_STEPS} adım tanımlanabilir.` });
  if (!def.steps.length) problems.push({ where: 'definition', index: null, message: 'En az bir adım ekleyin; son adım fiyatı verir.' });
  if (problems.length) return { ok: false, problems };

  def.constants.forEach((c, i) => {
    const key = claim('constant', i, c.name, 'bir sabitte kullanılıyor');
    if (typeof c.value !== 'number' || !Number.isFinite(c.value)) problems.push({ where: 'constant', index: i, message: 'Sabitin değeri boş ya da sayı değil.' });
    if (key) names.set(key, { label: c.name.trim(), type: 'number' });
  });

  const manualKeys: (string | null)[] = [];
  def.inputs.forEach((inp, i) => {
    const key = claim('input', i, inp.name, 'bir girdide kullanılıyor');
    manualKeys.push(key);
    const bad = (message: string) => problems.push({ where: 'input', index: i, message });
    const options = inp.options ?? [];
    if (inp.type === 'select') {
      if (options.length < 2) bad('Seçenek listesinde en az iki seçenek olmalı.');
      if (options.some((o) => !o.trim())) bad('Boş seçenek var.');
      if (new Set(options.map(foldName)).size !== options.length) bad('Aynı seçenek iki kez yazılmış.');
    }
    const has = inp.default !== null && inp.default !== undefined && inp.default !== '';
    if (has) {
      if (inp.type === 'number' && (typeof inp.default !== 'number' || !Number.isFinite(inp.default))) bad('Varsayılan değer sayı olmalı.');
      if (inp.type === 'bool' && typeof inp.default !== 'boolean') bad('Varsayılan değer evet ya da hayır olmalı.');
      if (inp.type === 'select' && !options.includes(String(inp.default))) bad('Varsayılan değer seçeneklerden biri olmalı.');
    } else if (!inp.required) {
      bad('Zorunlu olmayan girdiye varsayılan değer yazın; boş bırakılırsa o kullanılır (eksik değer 0 sayılmaz).');
    }
    if (key) names.set(key, { label: inp.name.trim(), type: INPUT_TYPE[inp.type] });
  });

  const stepKeys = def.steps.map((s, i) => claim('step', i, s.name, 'bir adımda kullanılıyor'));
  def.steps.forEach((s, i) => {
    const key = stepKeys[i];
    if (key) names.set(key, { label: s.name.trim(), type: 'number', later: true });
  });
  const steps: Compiled['steps'] = [];
  const used = new Set<string>();
  def.steps.forEach((s, i) => {
    const key = stepKeys[i];
    try {
      if (s.formula.length > FORMULA_MAX_LENGTH) throw new FormulaError(`Formül en çok ${FORMULA_MAX_LENGTH} karakter olabilir; adımlara bölün.`);
      const node = parseFormula(s.formula, names);
      if (checkTypes(node, names) !== 'number') throw new FormulaError('Adımın sonucu sayı olmalı (koşulu “eğer” içinde kullanın).');
      usedNames(node, used);
      if (key) steps.push({ key, name: s.name.trim(), node });
    } catch (e) {
      if (!(e instanceof FormulaError)) throw e;
      problems.push({ where: 'step', index: i, message: e.message });
    }
    if (key) names.set(key, { label: s.name.trim(), type: 'number' });
  });
  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    compiled: {
      def,
      steps,
      system: SYSTEM_INPUTS.filter((s) => used.has(s.key) || (!!s.alias && used.has(s.alias))),
      manual: def.inputs.map((input, i) => ({ key: manualKeys[i]!, input })),
    },
  };
}

export type SystemValues = Partial<Record<SystemKey, number | string | null>>;

/** Hesapta kullanılan girdi: teklifte olduğu gibi saklanır. */
export interface UsedInput {
  key: string;
  name: string;
  unit: string | null;
  value: FormulaValue;
  source: 'system' | 'manual' | 'default';
}

/** Teklifi hazırlayana sorulacak girdi. */
export interface AskedInput {
  key: string;
  name: string;
  label: string;
  unit: string | null;
  type: ManualInputType | 'text';
  options?: string[];
  default?: number | string | boolean | null;
  required: boolean;
  /** Sistem girdisi: değeri bulunamadığı için soruluyor. */
  system: boolean;
}

export interface StrategyResult {
  inputs: UsedInput[];
  steps: { name: string; value: number }[];
  price: number;
}

export type StrategyOutcome =
  | ({ ok: true } & StrategyResult)
  | { ok: false; missing: AskedInput[]; message: string; inputs: UsedInput[]; steps: { name: string; value: number }[]; failedStep: number | null };

const blank = (v: unknown) => v === undefined || v === null || v === '';

/** Elle yazılan değeri girdinin türüne çevirir; uymuyorsa anlaşılır hata. */
function readManual(name: string, type: AskedInput['type'], raw: unknown, options?: string[]): FormulaValue {
  if (type === 'number') {
    const v = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
    if (!Number.isFinite(v)) throw new FormulaError(`“${name}” için sayı yazın.`);
    return v;
  }
  if (type === 'bool') {
    if (typeof raw !== 'boolean') throw new FormulaError(`“${name}” için evet ya da hayır seçin.`);
    return raw;
  }
  const s = String(raw).trim().slice(0, 200);
  if (type === 'select' && !options?.includes(s)) throw new FormulaError(`“${name}” için listedeki seçeneklerden birini seçin.`);
  return s;
}

/**
 * Stratejiyi hesaplar. Sistemde değeri olmayan ya da boş bırakılan girdi 0 SAYILMAZ: `missing` ile geri sorulur.
 * `values` anahtarları girdinin katlanmış adıdır (foldName).
 */
export function runStrategy(c: Compiled, system: SystemValues, values: Record<string, unknown>): StrategyOutcome {
  const env = new Map<string, FormulaValue>();
  const inputs: UsedInput[] = [];
  const missing: AskedInput[] = [];
  const steps: { name: string; value: number }[] = [];
  const own = (k: string): unknown => (Object.prototype.hasOwnProperty.call(values, k) ? values[k] : undefined);
  let failedStep: number | null = null;
  try {
    for (const s of c.system) {
      const auto = system[s.key];
      const typed = own(s.key);
      if (blank(auto) && blank(typed)) {
        missing.push({ key: s.key, name: s.name, label: s.label, unit: s.unit, type: s.type === 'text' ? 'text' : 'number', required: true, system: true });
        continue;
      }
      const v = blank(auto) ? readManual(s.name, s.type === 'text' ? 'text' : 'number', typed) : (auto as FormulaValue);
      if (typeof v === 'number' && v < 0) throw new FormulaError(`“${s.name}” eksi olamaz.`);
      env.set(s.key, v);
      if (s.alias) env.set(s.alias, v);
      inputs.push({ key: s.key, name: s.name, unit: s.unit, value: v, source: blank(auto) ? 'manual' : 'system' });
    }
    for (const { key, input } of c.manual) {
      const name = input.name.trim();
      const raw = own(key);
      if (blank(raw) && input.required) {
        missing.push(askManual(key, input));
        continue;
      }
      const v = readManual(name, input.type, blank(raw) ? input.default : raw, input.options);
      env.set(key, v);
      inputs.push({ key, name, unit: input.unit?.trim() || null, value: v, source: blank(raw) ? 'default' : 'manual' });
    }
    if (missing.length) {
      return { ok: false, missing, message: `Eksik değer: ${missing.map((m) => m.name).join(', ')}.`, inputs, steps, failedStep };
    }
    for (const x of c.def.constants) env.set(foldName(x.name), x.value);
    c.steps.forEach((s, i) => {
      failedStep = i;
      const v = evaluate(s.node, env) as number;
      env.set(s.key, v);
      steps.push({ name: s.name, value: v });
    });
    const price = Math.round((steps[steps.length - 1].value + Number.EPSILON) * 100) / 100;
    if (price < 0) throw new FormulaError('Fiyat eksi çıktı.');
    if (price > MAX_PRICE) throw new FormulaError('Fiyat çok büyük çıktı.');
    return { ok: true, inputs, steps, price };
  } catch (e) {
    if (!(e instanceof FormulaError)) throw e;
    const at = failedStep !== null ? `“${c.steps[failedStep].name}” adımı: ` : '';
    return { ok: false, missing: [], message: at + e.message, inputs, steps, failedStep };
  }
}

export function askManual(key: string, input: StrategyInput): AskedInput {
  return {
    key,
    name: input.name.trim(),
    label: input.name.trim(),
    unit: input.unit?.trim() || null,
    type: input.type,
    ...(input.type === 'select' ? { options: input.options ?? [] } : {}),
    default: input.default ?? null,
    required: input.required,
    system: false,
  };
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Dışarıdan gelen tanımı yalnız bilinen alanlarla yeniden kurar: paylaşılan kopyaya ve teklife başka hiçbir bilgi
 * (müşteri, ciro, teklif) karışamaz.
 */
export function cleanDefinition(raw: unknown): StrategyDefinition {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max + 1) : []).map((x) => (x && typeof x === 'object' ? x : {}) as Record<string, unknown>);
  return {
    days: Number(o.days ?? 90),
    constants: list(o.constants, MAX_CONSTANTS).map((c) => ({
      name: text(c.name, NAME_MAX + 1),
      value: c.value === null || c.value === '' || c.value === undefined ? NaN : Number(c.value),
      unit: text(c.unit, 20) || null,
      note: text(c.note, 200) || null,
    })),
    inputs: list(o.inputs, MAX_INPUTS).map((i) => {
      const type: ManualInputType = i.type === 'select' || i.type === 'bool' ? i.type : 'number';
      const d = i.default;
      return {
        name: text(i.name, NAME_MAX + 1),
        type,
        unit: text(i.unit, 20) || null,
        options: type === 'select' && Array.isArray(i.options) ? i.options.slice(0, 50).map((x) => text(x, 80)) : [],
        default: typeof d === 'string' ? d.trim().slice(0, 80) || null : typeof d === 'number' || typeof d === 'boolean' ? d : null,
        required: i.required === true,
      };
    }),
    steps: list(o.steps, MAX_STEPS).map((s) => ({
      name: text(s.name, NAME_MAX + 1),
      formula: typeof s.formula === 'string' ? s.formula.trim().slice(0, FORMULA_MAX_LENGTH + 1) : '',
    })),
  };
}
