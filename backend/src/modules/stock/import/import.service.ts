import { normalizeName } from '../../materials/catalog-key.util';
import { MaterialCategoryEntity } from '../../materials/entities/material-category.entity';
import { CatalogApprovalGate } from '../../materials/services/catalog-approval.service';
import { stockTransaction } from '../../../common/shop/stock-transaction';
import { BadRequestException, ConflictException, Inject, Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, Not } from 'typeorm';
import { Workbook } from 'exceljs';
import { isSimpleCatalog } from '../../../common/shop/catalog-mode';
import { ShopContext } from '../../../common/shop/shop-context';
import { toCsv } from '../../../common/utils/csv.util';
import { normalizePhone } from '../../../common/utils/phone.util';
import { foldTr } from '../../../common/utils/search.util';
import { AuditService } from '../../audit/audit.service';
import { Customer } from '../../customers/entities/customer.entity';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import { PlateIntakeService } from '../../materials/services/plate-intake.service';
import { BatchPlateItemDto } from '../../materials/dto/batch-create-plates.dto';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { spreadReorderLevel } from '../../materials/low-stock.util';
import { Warehouse } from '../../warehouses/entities/warehouse.entity';
import { IMPORT_LIMIT_HOOK, ImportLimitHook } from './import-limit.hook';
import { ParsedFile, parseUpload } from './import-file';
import {
  IMPORT_COLUMNS,
  ImportKind,
  ImportMode,
  MaterialData,
  PartyData,
  mapHeaders,
  validateMaterial,
  validateParty,
} from './import-rules';

export type RowStatus = 'new' | 'update' | 'skip' | 'error';

export interface AnalyzedRow {
  row: number;
  status: RowStatus;
  messages: string[];
  /** Önizlemede gösterilen kısa özet (ad / tür ...). */
  label: string;
  existingId?: string;
  party?: PartyData;
  material?: MaterialData & { warehouseId?: string };
}

export interface ImportPreview {
  kind: ImportKind;
  mode: ImportMode;
  total: number;
  counts: Record<RowStatus, number>;
  warnings: string[];
  unknownColumns: string[];
  rows: Pick<AnalyzedRow, 'row' | 'status' | 'messages' | 'label'>[];
}

const KIND_TO_LIMIT = { materials: 'plates', customers: 'customers', suppliers: 'suppliers' } as const;

/** Tabaka sayısı: her tabaka ayrı kalem olduğundan limit hesabında miktar kadar sayılır. */
const plateCount = (m: MaterialData): number => (m.measurement === 'area' ? Math.max(1, m.quantity) : 1);

/**
 * Toplu içe aktarma: .xlsx / .csv → önizleme (satır satır hata) → onayla-uygula (TEK transaction).
 * Durum sunucuda tutulmaz: önizleme ve uygulama aynı dosyayı alır, uygulamada yeniden doğrulanır
 * (önizlemeden sonra değişen veriye karşı güvenli). Hatalı satır varsa hiçbir şey yazılmaz.
 */
@Injectable()
export class ImportService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly intake: PlateIntakeService,
    private readonly audit: AuditService,
    private readonly approval: CatalogApprovalGate,
    @Optional() @Inject(IMPORT_LIMIT_HOOK) private readonly limits?: ImportLimitHook,
  ) {}

  /** Şablon: ilk sayfada yalnız başlıklar, ikinci sayfada açıklama + örnek (içe aktarılmaz). */
  async template(kind: ImportKind, format: 'xlsx' | 'csv'): Promise<{ body: Buffer | string; contentType: string; fileName: string }> {
    const cols = IMPORT_COLUMNS[kind];
    const base = `sablon-${kind}`;
    if (format === 'csv') {
      return { body: toCsv([cols.map((c) => c.label)]), contentType: 'text/csv; charset=utf-8', fileName: `${base}.csv` };
    }
    const wb = new Workbook();
    const ws = wb.addWorksheet('Veri');
    ws.columns = cols.map((c) => ({ header: c.label, key: c.key, width: Math.max(14, c.label.length + 4) }));
    ws.getRow(1).font = { bold: true };
    const help = wb.addWorksheet('Açıklama');
    help.columns = [
      { header: 'Sütun', key: 'a', width: 20 },
      { header: 'Zorunlu', key: 'b', width: 10 },
      { header: 'Örnek', key: 'c', width: 28 },
      { header: 'Açıklama', key: 'd', width: 70 },
    ];
    help.getRow(1).font = { bold: true };
    cols.forEach((c) => help.addRow({ a: c.label, b: c.required ? 'Evet' : '', c: c.example, d: c.help }));
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return {
      body: buf,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: `${base}.xlsx`,
    };
  }

  async preview(kind: ImportKind, file: Parameters<typeof parseUpload>[0], mode: ImportMode): Promise<ImportPreview> {
    const { rows, parsed, unknown } = await this.analyze(kind, file, mode);
    return this.toPreview(kind, mode, rows, parsed.warnings, unknown);
  }

  async apply(
    kind: ImportKind,
    file: Parameters<typeof parseUpload>[0],
    mode: ImportMode,
  ): Promise<{ created: number; updated: number; skipped: number }> {
    const { rows, parsed, unknown } = await this.analyze(kind, file, mode);
    const preview = this.toPreview(kind, mode, rows, parsed.warnings, unknown);
    if (preview.counts.error > 0) {
      throw new BadRequestException({
        code: 'IMPORT_HAS_ERRORS',
        message: `${preview.counts.error} satırda hata var; dosyayı düzeltip yeniden yükleyin (hiçbir kayıt yazılmadı).`,
        counts: preview.counts,
        rows: preview.rows.filter((r) => r.status === 'error').slice(0, 50),
      });
    }
    const news = rows.filter((r) => r.status === 'new');
    const shopId = ShopContext.requireShopId();
    const count = kind === 'materials' ? news.reduce((n, r) => n + plateCount(r.material!), 0) : news.length;
    // İşlemden önce erken ret; asıl denetim yazma işleminin içinde (kilitli, güncel sayıyla).
    if (this.limits && count) await this.limits.assertCanAdd(shopId, KIND_TO_LIMIT[kind], count);

    const result = await stockTransaction(this.dataSource, async (manager) => {
      if (this.limits && count) await this.limits.assertCanAdd(shopId, KIND_TO_LIMIT[kind], count, manager);
      let created = 0;
      let updated = 0;
      if (kind === 'customers') {
        for (const r of rows) {
          if (r.status === 'new') {
            const p = r.party!;
            await manager.save(
              manager.create(Customer, { ...p, openingBalance: 0, currentBalance: 0 }),
            );
            created++;
          } else if (r.status === 'update') {
            await manager.update(Customer, { id: r.existingId! }, this.partyPatch(r.party!, true));
            updated++;
          }
        }
      } else if (kind === 'suppliers') {
        for (const r of rows) {
          if (r.status === 'new') {
            await manager.save(manager.create(Supplier, { ...r.party!, isActive: true }));
            created++;
          } else if (r.status === 'update') {
            await manager.update(Supplier, { id: r.existingId! }, this.partyPatch(r.party!, false));
            updated++;
          }
        }
      } else {
        const items: BatchPlateItemDto[] = [];
        for (const r of rows) {
          const m = r.material!;
          if (r.status === 'new') {
            items.push({
              categoryName: m.category,
              measurementType: m.measurement,
              brandName: m.brand,
              colorName: m.color,
              colorCode: m.colorCode,
              thicknessMm: m.thickness,
              // Tabakada en/boy hem standart ebat hem kalan ebattır (yeni tabaka tam boyutta).
              sheetWidthMm: m.width,
              sheetHeightMm: m.height,
              widthMm: m.width,
              heightMm: m.height,
              quantityInStock: m.quantity || undefined,
              warehouseId: m.warehouseId,
              reorderLevel: m.reorder,
              retailPrice: m.retailPrice,
            } as unknown as BatchPlateItemDto);
            created++;
          } else if (r.status === 'update') {
            const patch: { retailPrice?: number; reorderLevel?: number } = {};
            if (m.retailPrice != null) patch.retailPrice = m.retailPrice;
            if (m.reorder != null) patch.reorderLevel = m.reorder;
            if (Object.keys(patch).length) await manager.update(MaterialPlate, { id: r.existingId! }, patch);
            if (patch.reorderLevel != null) await spreadReorderLevel(manager, r.existingId!, patch.reorderLevel);
            updated++;
          }
        }
        // Parça parça (createBatch kalem başına şablon çözer); her biri AYNI transaction'da yazılır.
        for (let i = 0; i < items.length; i += 50) {
          try {
            await this.intake.createBatch({ items: items.slice(i, i + 50) }, manager, {
              type: 'initial',
              refType: 'import',
              note: 'Toplu içe aktarma',
            });
          } catch (e) {
            if (e instanceof ConflictException) {
              throw new BadRequestException(
                'Ayrıntılı katalogda yeni ürün türleri sistem yöneticisi onayı gerektiriyor; bu türler onaylanmadan içe aktarılamaz. ' +
                  'Önce türleri kataloğa ekleyin ya da onay bekleyin.',
              );
            }
            throw e;
          }
        }
      }
      return { created, updated, skipped: rows.filter((r) => r.status === 'skip').length };
    });

    await this.audit.record({
      action: 'import',
      entity: `stock/import/${kind}`,
      summary: `Toplu içe aktarma (${kind}): ${result.created} yeni, ${result.updated} güncellendi, ${result.skipped} atlandı`,
    });
    return result;
  }

  /** Güncelleme yaması: yalnız dosyada dolu gelen alanlar (boş hücre mevcut değeri silmez). */
  private partyPatch(p: PartyData, withPhoneNorm: boolean): Record<string, unknown> {
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(p)) if (v && k !== 'name') patch[k] = v;
    if (withPhoneNorm && p.phone) patch.phoneNormalized = normalizePhone(p.phone);
    return patch;
  }

  private toPreview(kind: ImportKind, mode: ImportMode, rows: AnalyzedRow[], warnings: string[], unknown: string[]): ImportPreview {
    const counts: Record<RowStatus, number> = { new: 0, update: 0, skip: 0, error: 0 };
    rows.forEach((r) => counts[r.status]++);
    return {
      kind,
      mode,
      total: rows.length,
      counts,
      warnings,
      unknownColumns: unknown,
      rows: rows.map((r) => ({ row: r.row, status: r.status, messages: r.messages, label: r.label })),
    };
  }

  private async analyze(kind: ImportKind, file: Parameters<typeof parseUpload>[0], mode: ImportMode) {
    const parsed = await parseUpload(file);
    if (!parsed.rows.length) throw new BadRequestException('Dosyada veri satırı yok (ilk satır başlık olmalı).');
    const { map, unknown, missing } = mapHeaders(kind, parsed.headers);
    if (missing.length) throw new BadRequestException(`Zorunlu sütun bulunamadı: ${missing.join(', ')}. Şablonu indirip başlıkları kullanın.`);
    const canon = (cells: Record<string, string>) => {
      const out: Record<string, string> = {};
      for (const [h, v] of Object.entries(cells)) if (map[h]) out[map[h]] = v;
      return out;
    };
    const rows =
      kind === 'materials'
        ? await this.analyzeMaterials(parsed, canon, mode)
        : await this.analyzeParties(kind, parsed, canon, mode);
    return { rows, parsed, unknown };
  }

  private async analyzeParties(
    kind: 'customers' | 'suppliers',
    parsed: ParsedFile,
    canon: (c: Record<string, string>) => Record<string, string>,
    mode: ImportMode,
  ): Promise<AnalyzedRow[]> {
    const manager = this.dataSource.manager;
    // Mevcut kayıtlar: anahtar → kimlik (vergi no, normalize telefon, katlanmış ad). Dükkân süzgeci sorguda kendiliğinden.
    const existing: { id: string; name: string; phone?: string | null; taxNumber?: string | null }[] =
      kind === 'customers'
        ? await manager.find(Customer, { select: { id: true, name: true, phone: true, taxNumber: true } })
        : await manager.find(Supplier, { select: { id: true, name: true, phone: true, taxNumber: true } });
    const nameKey = (name: string) => `a:${foldTr(name).replace(/\s+/g, ' ').trim()}`;
    const keyOf = (name: string, phone?: string | null, tax?: string | null) => {
      const keys: string[] = [];
      const t = (tax ?? '').replace(/\s/g, '');
      const ph = normalizePhone(phone);
      if (t) keys.push(`v:${t}`);
      if (ph) keys.push(`t:${ph}`);
      // Vergi no/telefon yoksa ad ile eşleşir (iki farklı "Ali" riskine karşı ad yalnız son çare).
      if (!keys.length) keys.push(nameKey(name));
      return keys;
    };
    const index = new Map<string, string>();
    for (const e of existing) for (const k of keyOf(e.name, e.phone, e.taxNumber)) if (!index.has(k)) index.set(k, e.id);
    for (const e of existing) if (!index.has(nameKey(e.name))) index.set(nameKey(e.name), e.id);
    // Ad dizini bütün kayıtları kapsar; yalnız satırda vergi no/telefon yoksa kullanılır.
    const seen = new Set<string>();

    return parsed.rows.map((pr) => {
      const { data, errors } = validateParty(canon(pr.cells));
      const label = data.name || '(adsız)';
      if (errors.length) return { row: pr.row, status: 'error', messages: errors, label };
      const keys = keyOf(data.name, data.phone, data.taxNumber);
      if (keys.some((k) => seen.has(k))) {
        return { row: pr.row, status: 'skip', messages: ['Dosyada yinelenen satır.'], label };
      }
      keys.forEach((k) => seen.add(k));
      seen.add(nameKey(data.name));
      const hit = keys.map((k) => index.get(k)).find(Boolean);
      if (hit) {
        return mode === 'update'
          ? { row: pr.row, status: 'update', messages: ['Mevcut kayıt güncellenecek.'], label, existingId: hit, party: data }
          : { row: pr.row, status: 'skip', messages: ['Zaten kayıtlı (yinelenen) — atlanacak.'], label };
      }
      return { row: pr.row, status: 'new', messages: [], label, party: data };
    });
  }

  private async analyzeMaterials(
    parsed: ParsedFile,
    canon: (c: Record<string, string>) => Record<string, string>,
    mode: ImportMode,
  ): Promise<AnalyzedRow[]> {
    const manager = this.dataSource.manager;
    const simple = isSimpleCatalog();
    const warehouses = await manager.find(Warehouse, { where: { isActive: true } });
    const whIndex = new Map<string, string>();
    for (const w of warehouses) {
      whIndex.set(foldTr(w.name).trim(), w.id);
      whIndex.set(foldTr(w.code).trim(), w.id);
    }
    const plates = await manager.find(MaterialPlate, {
      where: { sku: Not(IsNull()) },
      select: { id: true, sku: true },
      loadEagerRelations: false,
    });
    const skuIndex = new Map(plates.map((p) => [foldTr(p.sku!).trim(), p.id]));
    // Katalogda olmayan malzeme türünü yalnız sistem sahibi açar.
    const closed = await this.approval.categoryRequired();
    const categories = new Set((await manager.find(MaterialCategoryEntity)).map((c) => normalizeName(c.name)));
    const seenSku = new Set<string>();

    return parsed.rows.map((pr) => {
      const { data, errors, notes } = validateMaterial(canon(pr.cells), simple);
      const label = [data.category, data.thickness ? `${data.thickness} mm` : '', data.width && data.height ? `${data.width}x${data.height}` : '']
        .filter(Boolean)
        .join(' ');
      let warehouseId: string | undefined;
      if (data.warehouse) {
        warehouseId = whIndex.get(foldTr(data.warehouse).trim());
        if (!warehouseId) errors.push(`Depo bulunamadı: "${data.warehouse.slice(0, 40)}".`);
      }
      if (errors.length) return { row: pr.row, status: 'error', messages: errors, label };
      const material = { ...data, warehouseId };
      if (data.sku) {
        const k = foldTr(data.sku).trim();
        if (seenSku.has(k)) return { row: pr.row, status: 'skip', messages: ['Dosyada yinelenen stok kodu.'], label };
        seenSku.add(k);
        const hit = skuIndex.get(k);
        if (hit) {
          return mode === 'update'
            ? { row: pr.row, status: 'update', messages: ['Fiyat ve kritik seviye güncellenecek (stok miktarı değişmez).', ...notes], label, existingId: hit, material }
            : { row: pr.row, status: 'skip', messages: ['Bu stok kodu zaten kayıtlı — atlanacak.'], label };
        }
      }
      if (data.sku) {
        return {
          row: pr.row,
          status: 'error',
          messages: [`"${data.sku}" kodlu kalem stokta yok. Yeni kalemin kodunu sistem verir: bu hücreyi boş bırakın.`],
          label,
        };
      }
      if (closed && !categories.has(normalizeName(data.category))) {
        return {
          row: pr.row,
          status: 'error',
          messages: [`"${data.category}" katalogda yok. Önce Katalog sayfasından ekleyin; onaylanınca aktarın.`],
          label,
        };
      }
      return { row: pr.row, status: 'new', messages: notes, label, material };
    });
  }
}
