import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ShopFeatureRequired, ShopScope } from '../../common/shop/shop-access.decorator';
import { ChequesService } from './cheques.service';
import { InstallmentsService } from './installments.service';
import { CreateChequeDto, QueryChequeDto, UpdateChequeStatusDto } from './dto/cheque.dto';
import {
  CreateInstallmentPlanDto,
  PayInstallmentDto,
  QueryDueInstallmentsDto,
  QueryInstallmentPlanDto,
} from './dto/installment.dto';

/** Çek/senet portföyü. Tahsilat izniyle aynı kapı: okuma = payments okuma, yazma = payments yazma. */
@ApiTags('cheques')
@ApiBearerAuth()
@ShopScope('payments')
@ShopFeatureRequired('advancedFinance')
@Controller({ path: 'cheques', version: '1' })
export class ChequesController {
  constructor(private readonly cheques: ChequesService) {}

  @Post()
  create(@Body() dto: CreateChequeDto) {
    return this.cheques.create(dto);
  }

  @Get()
  findAll(@Query() q: QueryChequeDto) {
    return this.cheques.findAll(q);
  }

  /** Portföy özeti: duruma göre adet/tutar, vadesi geçen ve 7 gün içinde gelenler. */
  @Get('summary')
  summary() {
    return this.cheques.summary();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.cheques.findOne(id);
  }

  @Patch(':id/status')
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateChequeStatusDto) {
    return this.cheques.setStatus(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.cheques.remove(id);
  }
}

/** Taksitli tahsilat planları. */
@ApiTags('installments')
@ApiBearerAuth()
@ShopScope('payments')
@ShopFeatureRequired('advancedFinance')
@Controller({ path: 'installment-plans', version: '1' })
export class InstallmentsController {
  constructor(private readonly installments: InstallmentsService) {}

  @Post()
  create(@Body() dto: CreateInstallmentPlanDto) {
    return this.installments.create(dto);
  }

  @Get()
  findAll(@Query() q: QueryInstallmentPlanDto) {
    return this.installments.findAll(q);
  }

  /** Vadesi gelmiş ödenmemiş taksitler. */
  @Get('due')
  due(@Query() q: QueryDueInstallmentsDto) {
    return this.installments.due(q);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.installments.findOne(id);
  }

  @Post(':id/installments/:installmentId/pay')
  pay(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('installmentId', ParseUUIDPipe) installmentId: string,
    @Body() dto: PayInstallmentDto,
  ) {
    return this.installments.pay(id, installmentId, dto);
  }

  @Delete(':id')
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.installments.cancel(id);
  }
}
