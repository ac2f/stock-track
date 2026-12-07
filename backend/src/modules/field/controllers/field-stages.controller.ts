import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { ShopAccess } from '../../../common/shop/shop-access.decorator';
import { AdvanceJobStageDto, ReplaceStagesDto, SetJobStageDto } from '../dto/field.dto';
import { JobStagesService } from '../services/job-stages.service';

/** İş emri aşamaları ve pano. Okuma/ilerletme "İş kuyruğu" iznine, aşama listesinin düzenlenmesi "Ayarlar" iznine bağlıdır. */
@ApiTags('field')
@ApiBearerAuth()
@Controller({ path: 'field', version: '1' })
export class FieldStagesController {
  constructor(private readonly stages: JobStagesService) {}

  @ShopAccess('processing', 'read')
  @Get('stages')
  list() {
    return this.stages.list();
  }

  @ShopAccess('settings', 'write')
  @Put('stages')
  replace(@Body() dto: ReplaceStagesDto) {
    return this.stages.replace(dto.stages);
  }

  @ShopAccess('processing', 'read')
  @Get('board')
  board() {
    return this.stages.board();
  }

  @ShopAccess('processing', 'read')
  @Get('jobs/:id/stage-history')
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.stages.history(id);
  }

  @ShopAccess('processing', 'write')
  @Post('jobs/:id/stage')
  @HttpCode(200)
  setStage(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetJobStageDto, @CurrentUser() u: AuthenticatedUser) {
    return this.stages.setStage(id, dto.stageId, { id: u.id, name: u.fullName }, dto.note);
  }

  @ShopAccess('processing', 'write')
  @Post('jobs/:id/advance')
  @HttpCode(200)
  advance(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdvanceJobStageDto, @CurrentUser() u: AuthenticatedUser) {
    return this.stages.advance(id, { id: u.id, name: u.fullName }, dto.note);
  }
}
