import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ShopScope } from '../../../common/shop/shop-access.decorator';
import { CreateRecurringJobDto, RunRecurringJobDto, UpdateRecurringJobDto } from '../dto/recurring-job.dto';
import { RecurringJobsService } from '../services/recurring-jobs.service';

@ApiTags('processing')
@ApiBearerAuth()
@ShopScope('processing')
@Controller({ path: 'recurring-jobs', version: '1' })
export class RecurringJobsController {
  constructor(private readonly svc: RecurringJobsService) {}

  @Get()
  list() {
    return this.svc.list();
  }

  @Post()
  create(@Body() dto: CreateRecurringJobDto, @CurrentUser('id') userId: string) {
    return this.svc.create(dto, userId);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRecurringJobDto) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.remove(id);
  }

  /** Günü beklemeden şimdi kuyruğa bir iş düşürür. */
  @Post(':id/run')
  run(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RunRecurringJobDto) {
    return this.svc.runNow(id, undefined, dto?.nextRunOn);
  }
}
