import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/user-role.enum';
import { NoShop } from '../../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../../sync/sync.decorators';
import { QueryCustomerAccountsDto, UpdateCustomerAccountAdminDto } from '../dto/customer-account.dto';
import { CustomerAccountsService } from '../services/customer-accounts.service';

/** Platform › Müşteri hesapları (yalnız sistem sahibi): liste, onay/askıya alma, not. */
@ApiTags('platform')
@ApiBearerAuth()
@NoShop()
@PrimaryOnly()
@Roles(UserRole.OWNER)
@Controller({ path: 'platform/customer-accounts', version: '1' })
export class CustomerAccountsAdminController {
  constructor(private readonly accounts: CustomerAccountsService) {}

  @Get()
  list(@Query() q: QueryCustomerAccountsDto) {
    return this.accounts.adminList(q);
  }

  @Get('stats')
  stats() {
    return this.accounts.adminStats();
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerAccountAdminDto) {
    return this.accounts.adminUpdate(id, dto);
  }
}
