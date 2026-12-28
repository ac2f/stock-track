import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { configureFileStore, filePath, keepFile, openFile, pointedSha, pointerTo, sha256 } from './file-store';

describe('görsel ve ek klasörü', () => {
  let root: string;
  const warn = jest.fn();
  const setup = (writable = true) => configureFileStore({ dir: path.join(root, 'files'), copyDir: path.join(root, 'kopya'), writable, warn });
  const data = Buffer.from('%PDF-1.7 örnek');
  const sha = sha256(data);
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'files-'));
    setup();
  });
  afterEach(async () => {
    configureFileStore(null);
    await fs.rm(root, { recursive: true, force: true });
  });

  it('dosya klasöre yazılır, sütuna göstergesi gider; aynı dosya bir kez durur', async () => {
    const a = await keepFile(data);
    expect(pointedSha(a)).toBe(sha);
    expect((await keepFile(data)).equals(a)).toBe(true);
    expect(await fs.readdir(path.dirname(filePath(path.join(root, 'files'), sha)))).toEqual([sha]);
    expect((await openFile(a)).equals(data)).toBe(true);
  });

  it('klasör kapalıysa ya da yazılamıyorsa dosya veritabanında kalır', async () => {
    setup(false);
    expect(await keepFile(data)).toBe(data);
    await fs.writeFile(path.join(root, 'dolu'), '');
    configureFileStore({ dir: path.join(root, 'dolu'), copyDir: root, writable: true, warn });
    expect(await keepFile(data)).toBe(data);
    configureFileStore(null);
    expect(await keepFile(data)).toBe(data);
    expect(await openFile(data)).toBe(data);
  });

  it('kaybolan ya da bozulan dosya yedekteki kopyadan geri konur', async () => {
    const p = await keepFile(data);
    const live = filePath(path.join(root, 'files'), sha);
    const copy = filePath(path.join(root, 'kopya'), sha);
    await fs.mkdir(path.dirname(copy), { recursive: true });
    await fs.copyFile(live, copy);
    await fs.writeFile(live, Buffer.alloc(data.length, 1));
    expect((await openFile(p)).equals(data)).toBe(true);
    expect((await fs.readFile(live)).equals(data)).toBe(true);
    await fs.unlink(live);
    expect((await openFile(p)).equals(data)).toBe(true);
  });

  it('hiçbir yerde olmayan dosya bulunamadı der; göstergeye benzeyen yükleme kabul edilmez', async () => {
    await expect(openFile(pointerTo(sha))).rejects.toThrow('Dosya sunucuda bulunamadı.');
    await expect(keepFile(pointerTo(sha))).rejects.toThrow();
  });
});
