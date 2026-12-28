/**
 * Fiyat stratejisi formülleri: kendi çözümleyicimiz. Formül hiçbir zaman kod olarak çalıştırılmaz (eval / Function yok);
 * yalnız aşağıdaki işlemler ve adı verilen değerler bilinir, başka hiçbir şeye erişilemez.
 *
 * Yazım: ondalık virgül ya da nokta (0,5), değerleri `;` ya da boşluklu virgülle ayırma, + − × ÷ * / ^, ² ³,
 * karşılaştırma (= ≠ < > ≤ ≥), `ve`, `veya`, `değil(...)`, tırnak içinde yazı. Adlar boşluk içerebilir ("iş sayısı");
 * büyük/küçük harf ve Türkçe harf farkı gözetilmez.
 */
export class FormulaError extends Error {}

export type FormulaValue = number | boolean | string;
export type FormulaType = 'number' | 'bool' | 'text';

export const FORMULA_MAX_LENGTH = 500;
const MAX_DEPTH = 40;

const FOLD: Record<string, string> = {
  ı: 'i', İ: 'i', I: 'i', ş: 's', Ş: 's', ğ: 'g', Ğ: 'g', ü: 'u', Ü: 'u', ö: 'o', Ö: 'o', ç: 'c', Ç: 'c',
  â: 'a', Â: 'a', î: 'i', Î: 'i', û: 'u', Û: 'u',
};

/** Karakter başına bir karakter: katlanmış metindeki yer, asıl metindekiyle aynıdır. */
function foldChars(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (FOLD[c]) out += FOLD[c];
    else if (/\s/.test(c)) out += ' ';
    else {
      const l = c.toLowerCase();
      out += l.length === 1 ? l : c;
    }
  }
  return out;
}

/** Ad karşılaştırması için: harf büyüklüğü, Türkçe harf ve fazla boşluk farkı yok sayılır. */
export function foldName(s: string): string {
  return foldChars(s.normalize('NFC')).replace(/ +/g, ' ').trim();
}

interface Fn {
  label: string;
  min: number;
  max: number;
  run: (a: number[]) => number;
}

/** Kayan nokta artığı (0,1+0,2) yuvarlamayı bir üst kata taşımasın. */
const fuzz = (q: number) => 1e-9 * Math.max(1, Math.abs(q));

function step(kind: 'up' | 'down' | 'near', x: number, k: number): number {
  if (!(k > 0)) throw new FormulaError('Yuvarlama katı 0’dan büyük olmalı.');
  const q = x / k;
  const n = kind === 'up' ? Math.ceil(q - fuzz(q)) : kind === 'down' ? Math.floor(q + fuzz(q)) : Math.sign(q) * Math.round(Math.abs(q) + fuzz(q));
  return n * k;
}

const FNS: Record<string, Fn> = {
  enkucuk: { label: 'enküçük', min: 2, max: 20, run: (a) => Math.min(...a) },
  enbuyuk: { label: 'enbüyük', min: 2, max: 20, run: (a) => Math.max(...a) },
  karekok: {
    label: 'karekök', min: 1, max: 1,
    run: ([x]) => {
      if (x < 0) throw new FormulaError('Eksi sayının karekökü alınamaz.');
      return Math.sqrt(x);
    },
  },
  kupkok: { label: 'küpkök', min: 1, max: 1, run: ([x]) => Math.cbrt(x) },
  kok: {
    label: 'kök', min: 2, max: 2,
    run: ([x, n]) => {
      if (n === 0) throw new FormulaError('Kökün derecesi 0 olamaz.');
      if (n === 3) return Math.cbrt(x);
      return power(x, 1 / n);
    },
  },
  us: { label: 'üs', min: 2, max: 2, run: ([x, y]) => power(x, y) },
  ln: {
    label: 'ln', min: 1, max: 1,
    run: ([x]) => {
      if (!(x > 0)) throw new FormulaError('ln yalnız 0’dan büyük sayılarda hesaplanır.');
      return Math.log(x);
    },
  },
  mutlak: { label: 'mutlak', min: 1, max: 1, run: ([x]) => Math.abs(x) },
  yuvarla: {
    label: 'yuvarla', min: 1, max: 2,
    run: ([x, digits = 0]) => {
      if (!Number.isInteger(digits) || digits < 0 || digits > 6) throw new FormulaError('yuvarla: basamak sayısı 0 ile 6 arasında tam sayı olmalı.');
      return Number(step('near', x, 1 / 10 ** digits).toFixed(digits));
    },
  },
  yukariyuvarla: { label: 'yukarıyuvarla', min: 1, max: 2, run: ([x, k = 1]) => step('up', x, k) },
  asagiyuvarla: { label: 'aşağıyuvarla', min: 1, max: 2, run: ([x, k = 1]) => step('down', x, k) },
};
const ALIASES: Record<string, string> = { min: 'enkucuk', max: 'enbuyuk', kare_kok: 'karekok', sqrt: 'karekok' };

/** Ad olarak kullanılamayan sözcükler (katlanmış). */
export const RESERVED_WORDS: ReadonlySet<string> = new Set([
  ...Object.keys(FNS), ...Object.keys(ALIASES), 'eger', 'if', 've', 'veya', 'degil', 'evet', 'hayir',
]);

function power(x: number, y: number): number {
  if (x === 0 && y < 0) throw new FormulaError('0’ın eksi üssü alınamaz (sıfıra bölme).');
  if (x < 0 && !Number.isInteger(y)) throw new FormulaError('Eksi sayının kesirli üssü ya da kökü alınamaz.');
  return x ** y;
}

type Op = '+' | '-' | '*' | '/' | '^' | '=' | '!=' | '<' | '>' | '<=' | '>=' | 've' | 'veya';

export type Node =
  | { t: 'val'; v: FormulaValue }
  | { t: 'name'; key: string }
  | { t: 'neg'; a: Node }
  | { t: 'not'; a: Node }
  | { t: 'bin'; op: Op; a: Node; b: Node }
  | { t: 'fn'; fn: string; args: Node[] }
  | { t: 'if'; c: Node; a: Node; b: Node };

/** Formülde geçebilecek ad. `later`: bu adımdan sonra hesaplanan adım (kullanılamaz, ama açık söylenir). */
export interface KnownName {
  label: string;
  type: FormulaType;
  later?: boolean;
}

type Tok =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'name'; key: string }
  | { k: 'word'; key: string; raw: string }
  | { k: 'op'; v: string }
  | { k: 'end' };

const WORD_START = /[\p{L}_]/u;
const WORD_CHAR = /[\p{L}\p{Nd}_]/u;
const OPS: Record<string, string> = { '×': '*', '·': '*', '∙': '*', '÷': '/', '−': '-', '–': '-', '≤': '<=', '≥': '>=', '≠': '!=' };
const QUOTES: Record<string, string> = { '"': '"', "'": "'", '“': '”', '‘': '’', '”': '”', '’': '’' };

function tokenize(src: string, names: ReadonlyMap<string, KnownName>): Tok[] {
  const s = src.normalize('NFC');
  const folded = foldChars(s);
  const known = [...names.keys()].sort((a, b) => b.length - a.length);
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(c)) {
      const m = /^\d+(?:[.,]\d+)*/.exec(s.slice(i))![0];
      const parts = m.split(/[.,]/);
      if (parts.length > 2) {
        throw new FormulaError(`“${m}” anlaşılamadı: sayılarda binlik ayırıcı kullanmayın, değerleri “;” ile ayırın.`);
      }
      if (/^[1-9]\d{0,2}\.\d{3}$/.test(m)) {
        throw new FormulaError(`“${m}” belirsiz: bin için ${m.replace('.', '')}, ondalık için ${m.replace('.', ',')} yazın.`);
      }
      out.push({ k: 'num', v: Number(m.replace(',', '.')) });
      i += m.length;
      continue;
    }
    if (QUOTES[c]) {
      const end = s.indexOf(QUOTES[c], i + 1);
      if (end < 0) throw new FormulaError('Tırnak kapanmamış.');
      out.push({ k: 'str', v: s.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (WORD_START.test(c)) {
      // Önce bilinen adlar, en uzunu ("iş sayısı", "m²"); ad bir sözcüğün ortasında bitemez.
      const hit = known.find((n) => {
        const len = matchLength(folded, i, n);
        if (!len) return false;
        const next = s[i + len];
        return !next || !WORD_CHAR.test(next);
      });
      if (hit) {
        out.push({ k: 'name', key: hit });
        i += matchLength(folded, i, hit);
        continue;
      }
      let j = i + 1;
      while (j < s.length && WORD_CHAR.test(s[j])) j++;
      const raw = s.slice(i, j);
      out.push({ k: 'word', key: foldName(raw), raw });
      i = j;
      continue;
    }
    if (c === '²' || c === '³') {
      out.push({ k: 'op', v: '^' }, { k: 'num', v: c === '²' ? 2 : 3 });
      i++;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '!=' || two === '==' || two === '<>') {
      out.push({ k: 'op', v: two === '==' ? '=' : two === '<>' ? '!=' : two });
      i += 2;
      continue;
    }
    if (OPS[c]) out.push({ k: 'op', v: OPS[c] });
    else if ('+-*/^()=<>'.includes(c)) out.push({ k: 'op', v: c });
    else if (c === ';' || c === ',') out.push({ k: 'op', v: ';' });
    else if (c === '%') throw new FormulaError('“%” kullanılamaz: yüzde 20 için 0,20 yazın.');
    else throw new FormulaError(`“${c}” formülde kullanılamaz.`);
    i++;
  }
  out.push({ k: 'end' });
  return out;
}

/** `name` (tek boşluklu) metnin `at` yerinde mi? Metindeki fazla boşluk sayılmaz; eşleşen uzunluk döner. */
function matchLength(folded: string, at: number, name: string): number {
  let i = at;
  for (const ch of name) {
    if (folded[i] !== ch) return 0;
    i++;
    if (ch === ' ') while (folded[i] === ' ') i++;
  }
  return i - at;
}

export function parseFormula(src: string, names: ReadonlyMap<string, KnownName>): Node {
  if (!src.trim()) throw new FormulaError('Formül boş.');
  if (src.length > FORMULA_MAX_LENGTH) throw new FormulaError(`Formül en çok ${FORMULA_MAX_LENGTH} karakter olabilir; adımlara bölün.`);
  const toks = tokenize(src, names);
  let p = 0;
  let depth = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => {
    const t = peek();
    return t.k === 'op' && t.v === v;
  };
  const isWord = (v: string) => {
    const t = peek();
    return t.k === 'word' && t.key === v;
  };
  const describe = (t: Tok): string => {
    switch (t.k) {
      case 'end': return 'formülün sonu';
      case 'num': return `“${String(t.v).replace('.', ',')}”`;
      case 'str': return `“${t.v}”`;
      case 'name': return `“${names.get(t.key)!.label}”`;
      case 'word': return `“${t.raw}”`;
      case 'op': return `“${t.v}”`;
    }
  };
  const nested = <T>(fn: () => T): T => {
    if (++depth > MAX_DEPTH) throw new FormulaError('Formül çok iç içe; adımlara bölün.');
    const r = fn();
    depth--;
    return r;
  };
  const expect = (v: string, msg: string) => {
    if (!isOp(v)) throw new FormulaError(msg);
    p++;
  };

  const orExpr = (): Node => {
    let a = andExpr();
    while (isWord('veya')) {
      p++;
      a = { t: 'bin', op: 'veya', a, b: andExpr() };
    }
    return a;
  };
  const andExpr = (): Node => {
    let a = compare();
    while (isWord('ve')) {
      p++;
      a = { t: 'bin', op: 've', a, b: compare() };
    }
    return a;
  };
  const compare = (): Node => {
    const a = sum();
    const t = peek();
    if (t.k === 'op' && ['=', '!=', '<', '>', '<=', '>='].includes(t.v)) {
      p++;
      const b = sum();
      const n = peek();
      if (n.k === 'op' && ['=', '!=', '<', '>', '<=', '>='].includes(n.v)) {
        throw new FormulaError('Karşılaştırmalar art arda yazılamaz; “ve” ile birleştirin (x > 1 ve x < 5).');
      }
      return { t: 'bin', op: t.v as Op, a, b };
    }
    return a;
  };
  const sum = (): Node => {
    let a = product();
    while (isOp('+') || isOp('-')) {
      const op = (toks[p++] as { v: string }).v as Op;
      a = { t: 'bin', op, a, b: product() };
    }
    return a;
  };
  const product = (): Node => {
    let a = unary();
    while (isOp('*') || isOp('/')) {
      const op = (toks[p++] as { v: string }).v as Op;
      a = { t: 'bin', op, a, b: unary() };
    }
    return a;
  };
  const unary = (): Node =>
    nested(() => {
      if (isOp('-')) {
        p++;
        return { t: 'neg', a: unary() } as Node;
      }
      if (isOp('+')) {
        p++;
        return unary();
      }
      const a = atom();
      if (isOp('^')) {
        p++;
        // Sağdan sola: 2^3^2 = 2^9; −2^2 = −4.
        return { t: 'bin', op: '^', a, b: unary() } as Node;
      }
      return a;
    });
  const args = (label: string): Node[] => {
    expect('(', `“${label}” sözcüğünden sonra parantez açın.`);
    const list: Node[] = [];
    if (isOp(')')) throw new FormulaError(`“${label}” parantezinin içi boş.`);
    for (;;) {
      list.push(nested(orExpr));
      if (isOp(';')) {
        p++;
        continue;
      }
      expect(')', unexpected(`“${label}” parantezi kapanmamış`));
      return list;
    }
  };
  const unexpected = (what: string): string => {
    const t = peek();
    return t.k === 'end' ? `${what}.` : `${what}: ${describe(t)} beklenmiyordu.`;
  };
  const atom = (): Node => {
    const t = peek();
    p++;
    if (t.k === 'num' || t.k === 'str') return { t: 'val', v: t.v };
    if (t.k === 'name') {
      const n = names.get(t.key)!;
      if (n.later) throw new FormulaError(`“${n.label}” bu adımda henüz hesaplanmadı; onu yukarı taşıyın.`);
      if (isOp('(')) throw new FormulaError(`“${n.label}” ile parantez arasına işlem işareti koyun (ör. ×).`);
      return { t: 'name', key: t.key };
    }
    if (t.k === 'op' && t.v === '(') {
      const a = nested(orExpr);
      expect(')', unexpected('Parantez kapanmamış'));
      return a;
    }
    if (t.k === 'word') {
      if (t.key === 'evet' || t.key === 'hayir') return { t: 'val', v: t.key === 'evet' };
      if (t.key === 'degil') {
        const a = args('değil');
        if (a.length !== 1) throw new FormulaError('“değil” tek koşul ister.');
        return { t: 'not', a: a[0] };
      }
      if (t.key === 'eger' || t.key === 'if') {
        const a = args('eğer');
        if (a.length !== 3) {
          throw new FormulaError(`“eğer” üç bölüm ister: eğer(koşul; doğruysa; değilse). ${a.length} bölüm bulundu; bölümleri “;” ile ayırın.`);
        }
        return { t: 'if', c: a[0], a: a[1], b: a[2] };
      }
      const fn = FNS[t.key] ? t.key : ALIASES[t.key];
      if (fn && Object.prototype.hasOwnProperty.call(FNS, fn)) {
        const def = FNS[fn];
        const a = args(def.label);
        if (a.length < def.min || a.length > def.max) {
          const want = def.min === def.max ? `${def.min}` : def.max >= 20 ? `en az ${def.min}` : `${def.min} ya da ${def.max}`;
          throw new FormulaError(`“${def.label}” ${want} değer ister, ${a.length} değer bulundu; değerleri “;” ile ayırın.`);
        }
        return { t: 'fn', fn, args: a };
      }
      if (t.key === 'x') throw new FormulaError('“x” tanımlı değil; çarpma için × ya da * yazın.');
      throw new FormulaError(`“${t.raw}” tanımlı değil. Sabitlerde, girdilerde ya da önceki adımlarda böyle bir ad yok.`);
    }
    if (t.k === 'end') throw new FormulaError('Formül yarım kalmış: sonunda bir değer eksik.');
    throw new FormulaError(`${describe(t)} burada beklenmiyordu; bir değer eksik.`);
  };

  const root = nested(orExpr);
  const rest = peek();
  if (rest.k !== 'end') {
    if (rest.k === 'op' && rest.v === ')') throw new FormulaError('Fazladan kapanan parantez var.');
    if (rest.k === 'op' && rest.v === ';') throw new FormulaError('Virgül ya da “;” yalnız işlevlerin içinde kullanılır (ondalık virgülün iki yanında boşluk bırakmayın).');
    if (rest.k === 'word' && !RESERVED_WORDS.has(rest.key)) {
      if (rest.key === 'x') throw new FormulaError('“x” tanımlı değil; çarpma için × ya da * yazın.');
      throw new FormulaError(`“${rest.raw}” tanımlı değil. Sabitlerde, girdilerde ya da önceki adımlarda böyle bir ad yok.`);
    }
    throw new FormulaError(`${describe(rest)} öncesinde işlem işareti eksik (ör. ×).`);
  }
  return root;
}

const TYPE_LABEL: Record<FormulaType, string> = { number: 'sayı', bool: 'evet/hayır', text: 'yazı' };

/** Türleri denetler (yazıyla toplama gibi hatalar kaydetmeden bulunur); formülün sonuç türü döner. */
export function checkTypes(n: Node, names: ReadonlyMap<string, KnownName>): FormulaType {
  const want = (x: Node, type: FormulaType, where: string) => {
    const got = checkTypes(x, names);
    if (got !== type) throw new FormulaError(`${where} ${TYPE_LABEL[type]} bekleniyor, ${TYPE_LABEL[got]} verilmiş${x.t === 'name' ? ` (“${names.get(x.key)!.label}”)` : ''}.`);
  };
  switch (n.t) {
    case 'val':
      return typeof n.v === 'number' ? 'number' : typeof n.v === 'boolean' ? 'bool' : 'text';
    case 'name':
      return names.get(n.key)!.type;
    case 'neg':
      want(n.a, 'number', 'Eksi işaretinden sonra');
      return 'number';
    case 'not':
      want(n.a, 'bool', '“değil” içinde');
      return 'bool';
    case 'fn':
      n.args.forEach((a) => want(a, 'number', `“${FNS[n.fn].label}” içinde`));
      return 'number';
    case 'if': {
      want(n.c, 'bool', '“eğer” koşulunda');
      const a = checkTypes(n.a, names);
      if (checkTypes(n.b, names) !== a) throw new FormulaError('“eğer”in iki sonucu aynı türde olmalı (ikisi de sayı).');
      return a;
    }
    case 'bin': {
      if (n.op === 've' || n.op === 'veya') {
        want(n.a, 'bool', `“${n.op}” yanında`);
        want(n.b, 'bool', `“${n.op}” yanında`);
        return 'bool';
      }
      if (n.op === '=' || n.op === '!=') {
        const a = checkTypes(n.a, names);
        const b = checkTypes(n.b, names);
        if (a !== b) throw new FormulaError(`${TYPE_LABEL[a]} ile ${TYPE_LABEL[b]} karşılaştırılamaz (seçenekleri tırnak içinde yazın).`);
        return 'bool';
      }
      const cmp = n.op === '<' || n.op === '>' || n.op === '<=' || n.op === '>=';
      want(n.a, 'number', cmp ? 'Karşılaştırmada' : 'İşlemde');
      want(n.b, 'number', cmp ? 'Karşılaştırmada' : 'İşlemde');
      return cmp ? 'bool' : 'number';
    }
  }
}

/** Formülde geçen adlar. */
export function usedNames(n: Node, into: Set<string> = new Set()): Set<string> {
  switch (n.t) {
    case 'name': into.add(n.key); break;
    case 'neg': case 'not': usedNames(n.a, into); break;
    case 'bin': usedNames(n.a, into); usedNames(n.b, into); break;
    case 'fn': n.args.forEach((a) => usedNames(a, into)); break;
    case 'if': usedNames(n.c, into); usedNames(n.a, into); usedNames(n.b, into); break;
    case 'val': break;
  }
  return into;
}

export function evaluate(n: Node, values: ReadonlyMap<string, FormulaValue>): FormulaValue {
  const num = (x: Node): number => {
    const v = evaluate(x, values);
    if (typeof v !== 'number') throw new FormulaError('Sayı bekleniyordu.');
    return v;
  };
  const finite = (v: number): number => {
    if (!Number.isFinite(v)) throw new FormulaError('Sonuç hesaplanamayacak kadar büyük ya da tanımsız.');
    return v;
  };
  switch (n.t) {
    case 'val':
      return n.v;
    case 'name': {
      const v = values.get(n.key);
      if (v === undefined) throw new FormulaError('Bir girdinin değeri eksik.');
      return v;
    }
    case 'neg':
      return -num(n.a);
    case 'not':
      return evaluate(n.a, values) !== true;
    case 'fn':
      return finite(FNS[n.fn].run(n.args.map(num)));
    case 'if':
      // Yalnız seçilen yol hesaplanır: eğer(m² > 0; metre ÷ m²; 0) sıfıra bölmez.
      return evaluate(evaluate(n.c, values) === true ? n.a : n.b, values);
    case 'bin': {
      if (n.op === 've') return evaluate(n.a, values) === true && evaluate(n.b, values) === true;
      if (n.op === 'veya') return evaluate(n.a, values) === true || evaluate(n.b, values) === true;
      if (n.op === '=' || n.op === '!=') {
        const [a, b] = [evaluate(n.a, values), evaluate(n.b, values)];
        const same = typeof a === 'string' && typeof b === 'string' ? foldName(a) === foldName(b) : a === b;
        return n.op === '=' ? same : !same;
      }
      const a = num(n.a);
      const b = num(n.b);
      switch (n.op) {
        case '+': return finite(a + b);
        case '-': return finite(a - b);
        case '*': return finite(a * b);
        case '/':
          if (b === 0) throw new FormulaError('Sıfıra bölünüyor.');
          return finite(a / b);
        case '^': return finite(power(a, b));
        case '<': return a < b;
        case '>': return a > b;
        case '<=': return a <= b;
        case '>=': return a >= b;
      }
    }
  }
}
