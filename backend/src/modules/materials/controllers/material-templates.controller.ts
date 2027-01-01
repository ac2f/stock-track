import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateMaterialTemplateDto } from '../dto/create-material-template.dto';
import {
  MergeMaterialTemplatesDto,
  UpdateMaterialTemplateDto,
} from '../dto/update-material-template.dto';
import { MaterialTemplatesService } from '../services/material-templates.service';
import { AnyShopMember, ShopAccess, ShopFeatureRequired, ShopScope } from '../../../common/shop/shop-access.decorator';
import { RateLimit } from '../../../common/cache/rate-limit';
import { TemplateCommunityService } from '../services/template-community.service';
import { CommunityTemplateQueryDto } from '../dto/community-template-query.dto';
import { Cached } from '../../../common/cache/cached.decorator';
import { CacheGroup } from '../../../common/cache/cache.groups';
import { CatalogApprovalGate, pendingResponse } from '../services/catalog-approval.service';

@ApiTags('material-templates')
@ApiBearerAuth()
@ShopScope('catalog')
@Controller({ path: 'material-templates', version: '1' })
export class MaterialTemplatesController {
  constructor(
    private readonly templatesService: MaterialTemplatesService,
    private readonly communityService: TemplateCommunityService,
    private readonly approval: CatalogApprovalGate,
  ) {}

  /**
   * Şablon tanımı kataloğu yönetir. Ayrıntılı katalog kipinde (sistem sahibi hariç) onaya gider:
   * denetimler (aynı özellikte tür var mı, marka bu türün mü …) önce yapılır, geçerliyse 202 + talep.
   */
  @Post()
  async create(@Body() dto: CreateMaterialTemplateDto, @Res({ passthrough: true }) res: Response) {
    if (await this.approval.required()) {
      await this.templatesService.validateCreate(dto);
      res.status(202);
      return pendingResponse(await this.approval.submitTemplateCreate(dto, await this.templatesService.describe(dto)));
    }
    return this.templatesService.create(dto);
  }

  /**
   * Yeni ürün türü eklerken: BAŞKA işletmelerde tanımlı benzer türler (yalnız katalog özellikleri,
   * işletme kimliği yok). Ticaret özelliği gerekir; katalog yazma izni olan kullanır.
   * (`:id` rotasından ÖNCE tanımlıdır.)
   */
  @ShopFeatureRequired('trade')
  @ShopAccess('catalog', 'write')
  @RateLimit({ name: 'template-community', by: 'user', limit: 60, windowSeconds: 60 })
  @Get('community')
  community(@Query() q: CommunityTemplateQueryDto) {
    return this.communityService.suggest(q);
  }

  @Cached({ group: CacheGroup.CATALOG, ttl: 600 })
  @AnyShopMember()
  @Get()
  findAll(
    @Query('categoryId') categoryId?: string,
    @Query('search') search?: string,
  ) {
    return this.templatesService.findAll({ categoryId, search });
  }

  @AnyShopMember()
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.templatesService.findOne(id);
  }

  /** Ayrıntılı kipte düzenleme onaya gider (pasife alma dahil); onaylanana dek tür eski hâliyle kullanılır. */
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMaterialTemplateDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (await this.approval.required()) {
      const { template, values, before } = await this.templatesService.updateDiff(id, dto);
      const request = await this.approval.submitTemplateUpdate(
        template,
        { values, text: await this.templatesService.readable(values) },
        { values: before, text: await this.templatesService.readable(before) },
      );
      // Değişen bir şey yok: talep açılmaz.
      if (!request) return template;
      res.status(202);
      return pendingResponse(
        request,
        `"${template.name}" ürün türündeki değişiklik sistem yöneticisinin onayına gönderildi. Onaylanana dek eski hâliyle kullanılır.`,
      );
    }
    return this.templatesService.update(id, dto);
  }

  /** Kopyaları bu türe birleştirir (stok kalemleri taşınır, silinmez). */
  @Post(':id/merge')
  async merge(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MergeMaterialTemplatesDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Birleştirme kopyaları siler: ayrıntılı kipte silme gibi onaya gider.
    if (await this.approval.required()) {
      const { target, sources } = await this.templatesService.mergeParts(id, dto.sourceIds);
      if (sources.length) {
        res.status(202);
        return pendingResponse(
          await this.approval.submitTemplateMerge(target, sources),
          'Birleştirme sistem yöneticisinin onayına gönderildi. Onaylanana dek ürün türleri olduğu gibi durur.',
        );
      }
    }
    return this.templatesService.merge(id, dto.sourceIds);
  }

  /** Ayrıntılı kipte silme onaya gider; onaylanana dek ürün türü durur. */
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    if (await this.approval.required()) {
      // Kullanılan tür silinemez: talep hiç açılmaz (onayda da reddedilirdi).
      const template = await this.templatesService.assertRemovable(id);
      res.status(202);
      return pendingResponse(
        await this.approval.submitTemplateDelete(template, await this.templatesService.plateCount(id)),
        `"${template.name}" ürün türünün silinmesi sistem yöneticisinin onayına gönderildi. Onaylanana dek durur.`,
      );
    }
    return this.templatesService.remove(id);
  }
}
