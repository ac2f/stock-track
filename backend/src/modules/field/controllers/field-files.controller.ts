import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  PipeTransform,
  Post,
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
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ATTACHMENT_MAX_BYTES, downloadHeaders } from '../../../common/files/upload-check.util';
import { AnyShopMember } from '../../../common/shop/shop-access.decorator';
import type { ShopAccessInfo } from '../../shops/shop-access.service';
import { PrimaryOnly } from '../../sync/sync.decorators';
import { ParentKind } from '../field-access';
import { SetAttachmentVisibilityDto, UploadAttachmentDto, UploadProofDto } from '../dto/field.dto';
import { FieldFilesService } from '../services/field-files.service';

type Upload = { buffer?: Buffer; originalname?: string; size?: number };

class ParentKindPipe implements PipeTransform<string, ParentKind> {
  transform(value: string): ParentKind {
    if (value !== 'quotes' && value !== 'jobs') throw new BadRequestException('Kayıt türü "quotes" ya da "jobs" olmalı.');
    return value;
  }
}

const upload = () => FileInterceptor('file', { limits: { fileSize: ATTACHMENT_MAX_BYTES + 1, files: 1 } });
const UPLOAD_LIMIT = { name: 'field-upload', by: 'user' as const, limit: 60, windowSeconds: 3600, message: 'Çok fazla dosya yüklendi. Bir saat sonra deneyin.' };

/**
 * Teklif/işe ek dosya ve onaya sunulan prova (işletme tarafı). Alan izni bağlı kaydın türüne göre hizmet
 * katmanında aranır (teklif → Teklifler, iş → İş kuyruğu); bu yüzden rota `AnyShopMember` ile açılır.
 * Dosya içeriği yerel sunucuya eşitlenmediğinden yalnız merkezde çalışır.
 */
@ApiTags('field')
@ApiBearerAuth()
@AnyShopMember()
@PrimaryOnly()
@Controller({ path: 'field', version: '1' })
export class FieldFilesController {
  constructor(private readonly files: FieldFilesService) {}

  // ── Ekler ──────────────────────────────────────────────────────────

  @Get(':kind/:parentId/attachments')
  list(@CurrentShop() shop: ShopAccessInfo, @Param('kind', new ParentKindPipe()) kind: ParentKind, @Param('parentId', ParseUUIDPipe) parentId: string) {
    return this.files.listAttachments(shop, kind, parentId);
  }

  @RateLimit(UPLOAD_LIMIT)
  @Post(':kind/:parentId/attachments')
  @UseInterceptors(upload())
  add(
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser('id') userId: string,
    @Param('kind', new ParentKindPipe()) kind: ParentKind,
    @Param('parentId', ParseUUIDPipe) parentId: string,
    @Body() dto: UploadAttachmentDto,
    @UploadedFile() file?: Upload,
  ) {
    if (!file) throw new BadRequestException('Dosya (file) gerekli.');
    return this.files.addAttachment(shop, userId, kind, parentId, file, dto.customerVisible ?? false);
  }

  @Get('attachments/:id/file')
  async file(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.files.attachmentFile(shop, id);
    res.set(downloadHeaders(f.mimeType, f.fileName));
    return new StreamableFile(f.data);
  }

  @Patch('attachments/:id')
  setVisibility(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetAttachmentVisibilityDto) {
    return this.files.setVisibility(shop, id, dto.customerVisible);
  }

  @Delete('attachments/:id')
  @HttpCode(204)
  async remove(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.files.removeAttachment(shop, id);
  }

  // ── Prova ──────────────────────────────────────────────────────────

  @Get(':kind/:parentId/proofs')
  proofs(@CurrentShop() shop: ShopAccessInfo, @Param('kind', new ParentKindPipe()) kind: ParentKind, @Param('parentId', ParseUUIDPipe) parentId: string) {
    return this.files.listProofs(shop, kind, parentId);
  }

  @RateLimit(UPLOAD_LIMIT)
  @Post(':kind/:parentId/proofs')
  @UseInterceptors(upload())
  addProof(
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser('id') userId: string,
    @Param('kind', new ParentKindPipe()) kind: ParentKind,
    @Param('parentId', ParseUUIDPipe) parentId: string,
    @Body() dto: UploadProofDto,
    @UploadedFile() file?: Upload,
  ) {
    if (!file) throw new BadRequestException('Dosya (file) gerekli.');
    return this.files.addProof(shop, userId, kind, parentId, file, dto);
  }

  @Get('proofs/:id/file')
  async proofFile(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.files.proofFile(shop, id);
    res.set(downloadHeaders(f.mimeType, f.fileName));
    return new StreamableFile(f.data);
  }

  @Post('proofs/:id/withdraw')
  @HttpCode(200)
  withdraw(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string) {
    return this.files.withdrawProof(shop, id);
  }
}
