import { inspectDump } from './restore-plan.util';

const HEAD = '--\n-- PostgreSQL database dump\n--\n\n\\restrict abc\n';
const TAIL = '\n--\n-- PostgreSQL database dump complete\n--\n\n\\unrestrict abc\n\n';
const table = (n: string) => `CREATE TABLE public.${n} (\n    id uuid NOT NULL\n);\nCOPY public.${n} (id) FROM stdin;\n1\n\\.\n`;
const FULL = ['users', 'customers', 'material_plates'].map(table).join('');

describe('inspectDump: yüklenen yedek uygulanmadan önce', () => {
  it('sonu olan tam yedek', () => {
    expect(inspectDump(Buffer.from(HEAD + FULL + TAIL))).toEqual({ truncated: false, full: true });
  });

  it('satır sonunda kesilmiş yedek: sonu yok', () => {
    expect(inspectDump(Buffer.from(HEAD + FULL)).truncated).toBe(true);
  });

  it('pg_dump çıktısı olmayan SQL kesik sayılmaz, tam yedek de sayılmaz', () => {
    expect(inspectDump(Buffer.from('INSERT INTO customers VALUES (1);'))).toEqual({ truncated: false, full: false });
  });

  it('tek tablonun ya da yalnız yapının dökümü tam yedek değildir (öteki tablolar silinmesin)', () => {
    expect(inspectDump(Buffer.from(HEAD + table('customers') + TAIL)).full).toBe(false);
    const yapi = HEAD + FULL.replace(/COPY[\s\S]*?\\\.\n/g, '') + TAIL;
    expect(inspectDump(Buffer.from(yapi)).full).toBe(false);
  });
});
