import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RateLimit } from '../../common/cache/rate-limit';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { AddBusinessDto, AssignOwnerDto, CreateOwnerDto, MergeOwnerDto, UpdateOwnerDto } from './dto/owner.dto';
import { OwnersService } from './owners.service';
import { RegistrationService } from './registration.service';

/** İşletme sahibinin kendisi: uygulama içinden yeni işletme açar. */
@ApiTags('owners')
@ApiBearerAuth()
@NoShop()
@PrimaryOnly()
@Controller({ path: 'my-businesses', version: '1' })
export class MyBusinessesController {
  constructor(private readonly registration: RegistrationService) {}

  @RateLimit({ name: 'add-business', by: 'user', limit: 10, windowSeconds: 3600 })
  @Post()
  add(@CurrentUser() user: AuthenticatedUser, @Body() dto: AddBusinessDto) {
    return this.registration.addBusiness(user, dto);
  }
}

/** İşletme sahipleri (yalnız sistem sahibi). */
@ApiTags('platform')
@ApiBearerAuth()
@NoShop()
@PrimaryOnly()
@Roles(UserRole.OWNER)
@Controller({ path: 'platform', version: '1' })
export class OwnersAdminController {
  constructor(private readonly owners: OwnersService) {}

  @Get('owners')
  list() {
    return this.owners.list();
  }

  @Post('owners')
  create(@Body() dto: CreateOwnerDto) {
    return this.owners.create(dto);
  }

  @Patch('owners/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOwnerDto) {
    return this.owners.update(id, dto);
  }

  @Post('owners/:id/merge')
  @HttpCode(200)
  merge(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MergeOwnerDto) {
    return this.owners.merge(id, dto.intoId);
  }

  @Delete('owners/:id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.owners.remove(id);
  }

  @Patch('businesses/:id/owner')
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignOwnerDto) {
    return this.owners.assign(id, dto.ownerId);
  }
}
