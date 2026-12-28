import { createReadStream, promises as fs } from 'node:fs';
import type { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { POINTER_HEX, POINTER_HEX_LENGTH, sha256 } from '../../common/files/file-store';

/**
 * Yedekle dosya klasörünün bağı. Gece yedeği yalnız göstergeleri taşır, dosyalar yanındaki `dosyalar/` klasöründedir.
 * İndirilen ve Telegram'a giden yedek tek başına yeter: dosyalar SQL'in sonuna açıklama satırı olarak eklenir
 * (`psql` bu satırları yok sayar).
 */
const START = '\n-- STOCKTRACK DOSYALARI\n';
const LINE = '-- DOSYA ';
const END = '-- STOCKTRACK DOSYALARI BITTI ';

/** Yedekteki (düz ya da .gz) göstergelerin dosyaları. */
export async function shasInDump(file: string): Promise<Set<string>> {
  const raw = createReadStream(file, { highWaterMark: 1 << 20 });
  const stream: Readable = file.endsWith('.gz') ? raw.pipe(createGunzip()) : raw;
  raw.on('error', (e) => stream.destroy(e));
  const out = new Set<string>();
  let tail = '';
  for await (const chunk of stream) {
    const text = tail + (chunk as Buffer).toString('latin1');
    for (const m of text.matchAll(POINTER_HEX)) out.add(m[1]);
    tail = text.slice(-(POINTER_HEX_LENGTH - 1));
  }
  return out;
}

/** Dosyaları yedeğin sonuna ekler; bulunamayanların sayısını döner. */
export async function appendFiles(file: string, shas: Iterable<string>, read: (sha: string) => Promise<Buffer | null>): Promise<number> {
  const h = await fs.open(file, 'a');
  let written = 0;
  let missing = 0;
  try {
    for (const sha of shas) {
      const data = await read(sha);
      if (!data) {
        missing++;
        continue;
      }
      if (!written) await h.write(START);
      await h.write(`${LINE}${sha} ${data.toString('base64')}\n`);
      written++;
    }
    if (written) await h.write(`${END}${written}\n`);
  } finally {
    await h.close();
  }
  return missing;
}

export interface SplitDump {
  sql: Buffer;
  /** Dosya bölümü var ama sonu yok. */
  truncated: boolean;
  files: () => Generator<{ sha: string; data: Buffer }>;
}

/** Yedeği SQL ve dosyalar olarak ayırır. */
export function splitDump(dump: Buffer): SplitDump {
  const at = dump.lastIndexOf(START);
  if (at < 0) return { sql: dump, truncated: false, files: function* () {} };
  const section = dump.subarray(at + START.length);
  const lines = function* () {
    for (let from = 0; from < section.length; ) {
      const nl = section.indexOf(10, from);
      const to = nl < 0 ? section.length : nl;
      yield { line: section.subarray(from, to), ended: nl >= 0 };
      from = to + 1;
    }
  };
  let count = 0;
  let finished = false;
  for (const { line } of lines()) {
    if (line.subarray(0, LINE.length).toString('latin1') === LINE) count++;
    else if (line.subarray(0, END.length).toString('latin1') === END) finished = Number(line.subarray(END.length).toString('latin1')) === count;
  }
  return {
    sql: dump.subarray(0, at + 1),
    truncated: !finished,
    files: function* () {
      for (const { line } of lines()) {
        if (line.subarray(0, LINE.length).toString('latin1') !== LINE) continue;
        const sha = line.subarray(LINE.length, LINE.length + 64).toString('latin1');
        const data = Buffer.from(line.subarray(LINE.length + 65).toString('latin1'), 'base64');
        // Elle değiştirilmiş satır başka bir dosyanın yerine geçmesin.
        if (sha256(data) === sha) yield { sha, data };
      }
    },
  };
}
