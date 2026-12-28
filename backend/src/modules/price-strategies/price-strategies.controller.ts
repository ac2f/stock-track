import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RateLimit } from '../../common/cache/rate-limit';
import { ShopAccess, ShopScope } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly, SyncSkip } from '../sync/sync.decorators';
import {
  CalculateStrategyDto,
  CreatePriceStrategyDto,
  StrategyCodeDto,
  TestPriceStrategyDto,
  UpdatePriceStrategyDto,
} from './dto/price-strategy.dto';
import { PriceStrategiesService } from './price-strategies.service';

/**
 * Fiyat stratejileri. Oluşturma, düzenleme ve paylaşma `strategies` izni ister (işletme sahibi/yöneticisi ya da izin
 * verdiği kişi); teklif hazırlayabilen herkes `usable` ve `calculate` ile uygular.
 */
@ApiTags('price-strategies')
@ApiBearerAuth()
@ShopScope('strategies')
@Controller({ path: 'price-strategies', version: '1' })
export class PriceStrategiesController {
  constructor(private readonly service: PriceStrategiesService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Get('usable')
  @ShopAccess('quotes', 'read')
  usable() {
    return this.service.usable();
  }

  @Get('vocabulary')
  vocabulary() {
    return this.service.vocabulary();
  }

  /** Kaydetmeden deneme (yalnız hesap: denetim kaydına ve eşitlemeye girmez). */
  @Post('test')
  @SyncSkip()
  @HttpCode(200)
  test(@Body() dto: TestPriceStrategyDto) {
    return this.service.test(dto);
  }

  /** Numaralar denenerek bulunamasın: iki uç aynı sınırı paylaşır. */
  @Post('shared/preview')
  @PrimaryOnly()
  @RateLimit({ name: 'strategy-code', by: 'shop', limit: 30, windowSeconds: 3600 })
  @HttpCode(200)
  sharedPreview(@Body() dto: StrategyCodeDto) {
    return this.service.sharedPreview(dto.code);
  }

  @Post('shared/copy')
  @PrimaryOnly()
  @RateLimit({ name: 'strategy-code', by: 'shop', limit: 30, windowSeconds: 3600 })
  copyShared(@Body() dto: StrategyCodeDto) {
    return this.service.copyShared(dto.code);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(id);
  }

  @Post()
  create(@Body() dto: CreatePriceStrategyDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePriceStrategyDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.service.remove(id);
  }

  @Post(':id/share')
  @PrimaryOnly()
  @HttpCode(200)
  share(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.setShared(id, true);
  }

  @Delete(':id/share')
  @PrimaryOnly()
  unshare(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.setShared(id, false);
  }

  @Post(':id/calculate')
  @ShopAccess('quotes', 'write')
  @SyncSkip()
  @HttpCode(200)
  calculate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CalculateStrategyDto) {
    return this.service.calculate(id, dto);
  }
}
