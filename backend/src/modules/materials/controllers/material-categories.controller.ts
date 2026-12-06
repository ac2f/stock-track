import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateMaterialCategoryDto } from '../dto/create-material-category.dto';
import { UpdateMaterialCategoryDto } from '../dto/update-material-category.dto';
import { MaterialCategoriesService } from '../services/material-categories.service';
import { AnyShopMember, ShopScope } from '../../../common/shop/shop-access.decorator';
import { Cached } from '../../../common/cache/cached.decorator';
import { CatalogApprovalGate, pendingResponse } from '../services/catalog-approval.service';
import { CacheGroup } from '../../../common/cache/cache.groups';

@ApiTags('material-categories')
@ApiBearerAuth()
@ShopScope('catalog')
@Controller({ path: 'material-categories', version: '1' })
export class MaterialCategoriesController {
  constructor(
    private readonly categoriesService: MaterialCategoriesService,
    private readonly approval: CatalogApprovalGate,
  ) {}

  /**
   * Ayrıntılı katalog kipinde (sistem sahibi hariç) yeni tür onaya gider: 202 + talep döner. Aynı
   * adda tür zaten varsa talep açılmaz, mevcut tür döner.
   */
  @Post()
  async create(@Body() dto: CreateMaterialCategoryDto, @Res({ passthrough: true }) res: Response) {
    if (await this.approval.required()) {
      const existing = await this.categoriesService.findByName(dto.name);
      if (existing) return existing;
      res.status(202);
      return pendingResponse(await this.approval.submitCategoryCreate(dto));
    }
    return this.categoriesService.create(dto);
  }

  @Cached({ group: CacheGroup.CATALOG, ttl: 600 })
  @AnyShopMember()
  @Get()
  findAll() {
    return this.categoriesService.findAll();
  }

  @AnyShopMember()
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.categoriesService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMaterialCategoryDto,
  ) {
    return this.categoriesService.update(id, dto);
  }

  /** Ayrıntılı kipte silme onaya gider; onaylanana dek tür durur. */
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    if (await this.approval.required()) {
      // Kullanılan tür silinemez: talep hiç açılmaz (onayda da reddedilirdi).
      const category = await this.categoriesService.assertRemovable(id);
      res.status(202);
      return pendingResponse(
        await this.approval.submitCategoryDelete(category),
        `"${category.name}" türünün silinmesi sistem yöneticisinin onayına gönderildi. Onaylanana dek tür durur.`,
      );
    }
    return this.categoriesService.remove(id);
  }
}
