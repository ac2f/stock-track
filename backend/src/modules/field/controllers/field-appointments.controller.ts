import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentShop } from '../../../common/decorators/current-shop.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ShopScope } from '../../../common/shop/shop-access.decorator';
import type { ShopAccessInfo } from '../../shops/shop-access.service';
import { CreateAppointmentDto, QueryAppointmentsDto, QueryMineDto, UpdateAppointmentDto } from '../dto/field.dto';
import { FieldAppointmentsService } from '../services/field-appointments.service';

/**
 * Keşif / montaj / teslim randevuları ("İş kuyruğu" alanı: GET okuma, diğerleri yazma). Çalışanın
 * düzenleme sınırı (yalnız atandığı randevu) hizmet katmanında uygulanır.
 */
@ApiTags('field')
@ApiBearerAuth()
@ShopScope('processing')
@Controller({ path: 'field/appointments', version: '1' })
export class FieldAppointmentsController {
  constructor(private readonly svc: FieldAppointmentsService) {}

  @Get()
  list(@Query() q: QueryAppointmentsDto) {
    return this.svc.list(q);
  }

  @Get('members')
  members() {
    return this.svc.members();
  }

  /** "Bugünkü işlerim". `:id` yolundan ÖNCE tanımlı. */
  @Get('mine')
  mine(@CurrentUser('id') userId: string, @Query() q: QueryMineDto) {
    return this.svc.mineToday(userId, q.from, q.to);
  }

  @Post()
  create(@CurrentShop() shop: ShopAccessInfo, @CurrentUser('id') userId: string, @Body() dto: CreateAppointmentDto) {
    return this.svc.create(shop, userId, dto);
  }

  @Patch(':id')
  update(@CurrentShop() shop: ShopAccessInfo, @CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAppointmentDto) {
    return this.svc.update(shop, userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.svc.remove(shop, id);
  }
}
