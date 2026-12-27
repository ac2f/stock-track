import { BadRequestException } from '@nestjs/common';
import { assertSafeZip, parseUpload, splitCsv } from './import-file';
import { mapHeaders, parseMeasurement, parseNumber, validateMaterial, validateParty } from './import-rules';
import { Workbook } from 'exceljs';

const csv = (text: string, name = 'x.csv') => ({ buffer: Buffer.from(text, 'utf8'), originalname: name });

describe('import-rules', () => {
  it('Türkçe ve İngilizce sayı biçimlerini okur', () => {
    expect(parseNumber('1.250,50')).toBe(1250.5);
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber('1.250')).toBe(1250);
    expect(parseNumber('3.5')).toBe(3.5);
    expect(parseNumber('1,250.75')).toBe(1250.75);
    expect(parseNumber('abc')).toBeNaN();
  });

  it("Excel'in sayı hücresindeki ondalık binlik ayracı sanılmaz (12,125 → 12125 olmaz)", async () => {
    const wb = new Workbook();
    const ws = wb.addWorksheet('Veri');
    ws.addRow(['Tür', 'Miktar', 'Satış Fiyatı']);
    ws.addRow(['Rulo', 2.125, 12.125]);
    const { rows } = await parseUpload({ buffer: Buffer.from(await wb.xlsx.writeBuffer()), originalname: 'a.xlsx' });
    expect(parseNumber(rows[0].cells['Miktar'])).toBe(2.125);
    expect(parseNumber(rows[0].cells['Satış Fiyatı'])).toBe(12.125);
  });

  it('ölçü türü eşanlamlılarını tanır', () => {
    expect(parseMeasurement('Tabaka')).toBe('area');
    expect(parseMeasurement('mt')).toBe('length');
    expect(parseMeasurement('Adet')).toBe('piece');
    expect(parseMeasurement('xyz')).toBeNull();
  });

  it('başlıkları eşanlamlılarla eşler ve eksik zorunlu sütunu bildirir', () => {
    const r = mapHeaders('customers', ['Müşteri', 'TEL', 'Vergi No.', 'Bilinmeyen']);
    expect(r.map).toEqual({ Müşteri: 'name', TEL: 'phone', 'Vergi No.': 'taxNumber' });
    expect(r.unknown).toEqual(['Bilinmeyen']);
    expect(mapHeaders('materials', ['Marka']).missing).toEqual(['Tür']);
  });

  it('cari satırında hataları satır satır verir', () => {
    expect(validateParty({ name: '' }).errors).toContain('Ad boş olamaz.');
    expect(validateParty({ name: 'A', email: 'yanlis' }).errors).toContain('E-posta geçersiz.');
    expect(validateParty({ name: 'A', taxNumber: '123' }).errors[0]).toMatch(/10 ya da 11/);
    const ok = validateParty({ name: ' Ali ', phone: '0532 123 45 67', taxNumber: '1234567890' });
    expect(ok.errors).toEqual([]);
    expect(ok.data.name).toBe('Ali');
  });

  it('tabaka satırında en/boy ve tam sayı miktar ister', () => {
    expect(validateMaterial({ category: 'Pleksi', measurement: 'tabaka' }, false).errors).toContain('Tabaka için En ve Boy (mm) zorunlu.');
    const r = validateMaterial({ category: 'Pleksi', width: '1220', height: '2440', quantity: '2,5' }, false);
    expect(r.errors).toContain('Tabakada miktar tam sayı olmalı (her tabaka ayrı kalem).');
    const ok = validateMaterial({ category: 'Pleksi', width: '1220', height: '2440', quantity: '5' }, false);
    expect(ok.errors).toEqual([]);
    expect(ok.data.measurement).toBe('area');
  });

  it('basit katalog kipinde marka/renk/kalınlığı yok sayar ve not düşer', () => {
    const r = validateMaterial({ category: 'Folyo', brand: 'X', color: 'Mavi', thickness: '3', quantity: '4' }, true);
    expect(r.data.brand).toBeUndefined();
    expect(r.data.thickness).toBeUndefined();
    expect(r.notes).toHaveLength(1);
    expect(r.data.measurement).toBe('piece');
  });

  it('negatif ve sayı olmayan alanları reddeder', () => {
    const r = validateMaterial({ category: 'A', quantity: 'on', retailPrice: '-3' }, false);
    expect(r.errors.length).toBe(2);
  });
});

describe('import-file', () => {
  it('noktalı virgül, tırnak ve çok satırlı hücreyi ayrıştırır', () => {
    expect(splitCsv('a;b\r\n"x;y";"he said ""hi"""\r\n')).toEqual([['a', 'b'], ['x;y', 'he said "hi"']]);
    expect(splitCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('CSV satırlarını başlıklarla okur, boş satırı atlar, formülü düz metin bırakır', async () => {
    const p = await parseUpload(csv('\uFEFFAd;Telefon\nAli;0532\n;\n=1+1;x\n'));
    expect(p.headers).toEqual(['Ad', 'Telefon']);
    expect(p.rows.map((r) => r.cells.Ad)).toEqual(['Ali', '=1+1']);
    expect(p.rows[0].row).toBe(2);
  });

  it('makrolu/eski biçimi ve uzantısız dosyayı reddeder', async () => {
    await expect(parseUpload(csv('a', 'x.xlsm'))).rejects.toThrow(BadRequestException);
    await expect(parseUpload(csv('a', 'x.xls'))).rejects.toThrow(BadRequestException);
    await expect(parseUpload(undefined)).rejects.toThrow(/Dosya/);
  });

  it('2000 satırı aşan CSV reddedilir', async () => {
    const body = 'Ad\n' + Array.from({ length: 2001 }, (_, i) => `n${i}`).join('\n');
    await expect(parseUpload(csv(body))).rejects.toThrow(/2000/);
    const ok = 'Ad\n' + Array.from({ length: 2000 }, (_, i) => `n${i}`).join('\n');
    expect((await parseUpload(csv(ok))).rows).toHaveLength(2000);
  });

  it('5 MB üstü dosyayı reddeder', async () => {
    await expect(parseUpload({ buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 97), originalname: 'x.csv' })).rejects.toThrow(/5 MB/);
  });

  it('xlsx okur: formül hücresini yok sayar ve uyarır', async () => {
    const wb = new Workbook();
    const ws = wb.addWorksheet('Veri');
    ws.addRow(['Ad', 'Telefon']);
    ws.addRow(['Ali', 5321234567]);
    ws.addRow([{ formula: '1+1', result: 2 }, 'x']);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const p = await parseUpload({ buffer, originalname: 'a.xlsx' });
    expect(p.rows[0].cells).toEqual({ Ad: 'Ali', Telefon: '5321234567' });
    expect(p.rows[1].cells).toEqual({ Telefon: 'x' });
    expect(p.warnings[0]).toMatch(/formül/);
  });

  it('xlsx adlı ama zip olmayan dosyayı reddeder', async () => {
    await expect(parseUpload({ buffer: Buffer.from('düz metin'), originalname: 'a.xlsx' })).rejects.toThrow(/Geçersiz/);
  });

  it('zip bombasını (açılmış boyutu dev) kitaplığa vermeden reddeder', () => {
    // Tek girişli sahte zip: merkez dizininde açılmış boyut 100 MB.
    const name = Buffer.from('a.xml');
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt32LE(100 * 1024 * 1024, 24);
    central.writeUInt16LE(name.length, 28);
    name.copy(central, 46);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(0, 16);
    expect(() => assertSafeZip(Buffer.concat([central, eocd]))).toThrow(/çok büyük/);
  });
});
