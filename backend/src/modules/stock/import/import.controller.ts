import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RateLimit } from '../../../common/cache/rate-limit';
import { CurrentShop } from '../../../common/decorators/current-shop.decorator';
import { AnyShopMember } from '../../../common/shop/shop-access.decorator';
import { can, ShopModule } from '../../../common/shop/shop-permissions';
import { ShopAccessInfo } from '../../shops/shop-access.service';
import { PrimaryOnly } from '../../sync/sync.decorators';
import { IMPORT_MAX_BYTES } from './import-file';
import { IMPORT_KINDS, ImportKind, ImportMode } from './import-rules';
import { ImportService } from './import.service';

/** İçe aktarılan türün yazma izni istediği alan. */
const KIND_MODULE: Record<ImportKind, ShopModule> = {
  materials: 'stock',
  customers: 'customers',
  suppliers: 'purchases',
};

const upload = () => FileInterceptor('file', { limits: { fileSize: IMPORT_MAX_BYTES + 1, files: 1 } });
const heavy = () => RateLimit({ name: 'stock-import', by: 'shop', limit: 20, windowSeconds: 3600 });

/**
 * Toplu içe aktarma (docs/STOK.md). Tür yolda olduğundan izin elle denetlenir: stok → "Stok ve depo",
 * müşteri → "Müşteriler", tedarikçi → "Satın alma" yazma izni. Dosya yükleyen uçlar yalnız merkezde çalışır.
 */
@ApiTags('stock-import')
@ApiBearerAuth()
@AnyShopMember()
@Controller({ path: 'stock/import', version: '1' })
export class ImportController {
  constructor(private readonly imports: ImportService) {}

  private kind(raw: string, shop: ShopAccessInfo, level: 'read' | 'write'): ImportKind {
    if (!(IMPORT_KINDS as string[]).includes(raw)) throw new BadRequestException('Bilinmeyen içe aktarma türü.');
    const kind = raw as ImportKind;
    if (!shop.isOwner && !can(shop.permissions, KIND_MODULE[kind], level)) {
      throw new ForbiddenException('Bu içe aktarma için yetkiniz yok.');
    }
    return kind;
  }

  private mode(raw: unknown): ImportMode {
    return raw === 'update' ? 'update' : 'skip';
  }

  @Get(':kind/template')
  async template(
    @Param('kind') kindRaw: string,
    @Query('format') format: string | undefined,
    @CurrentShop() shop: ShopAccessInfo,
    @Res({ passthrough: true }) res: Response,
  ) {
    const kind = this.kind(kindRaw, shop, 'write');
    const t = await this.imports.template(kind, format === 'csv' ? 'csv' : 'xlsx');
    res.set({ 'Content-Type': t.contentType, 'Content-Disposition': `attachment; filename="${t.fileName}"` });
    return typeof t.body === 'string' ? t.body : new StreamableFile(t.body);
  }

  @PrimaryOnly()
  @heavy()
  @Post(':kind/preview')
  @UseInterceptors(upload())
  preview(
    @Param('kind') kindRaw: string,
    @UploadedFile() file: { buffer?: Buffer; originalname?: string } | undefined,
    @Body('mode') mode: string | undefined,
    @CurrentShop() shop: ShopAccessInfo,
  ) {
    return this.imports.preview(this.kind(kindRaw, shop, 'write'), file, this.mode(mode));
  }

  @PrimaryOnly()
  @heavy()
  @Post(':kind/apply')
  @UseInterceptors(upload())
  apply(
    @Param('kind') kindRaw: string,
    @UploadedFile() file: { buffer?: Buffer; originalname?: string } | undefined,
    @Body('mode') mode: string | undefined,
    @CurrentShop() shop: ShopAccessInfo,
  ) {
    return this.imports.apply(this.kind(kindRaw, shop, 'write'), file, this.mode(mode));
  }
}
