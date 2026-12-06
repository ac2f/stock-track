import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RateLimit } from '../../../common/cache/rate-limit';
import { Public } from '../../../common/decorators/public.decorator';
import { PrimaryOnly, SyncSkip } from '../../sync/sync.decorators';
import { RegisterCustomerDto } from '../dto/customer-account.dto';
import { CustomerAccountsService } from '../services/customer-accounts.service';

/** Oturumdan ÖNCE: müşteri hesabı kaydı (işletme kaydından ayrı; dükkân açılmaz). */
@ApiTags('customer-registration')
@Controller({ path: 'customer-registration', version: '1' })
export class CustomerRegistrationController {
  constructor(private readonly accounts: CustomerAccountsService) {}

  @Public()
  @SyncSkip()
  @PrimaryOnly()
  @RateLimit(
    { name: 'cust-register-ip', by: 'ip', limit: 15, windowSeconds: 3600, message: 'Bu adresten çok fazla kayıt denendi. Bir saat sonra tekrar deneyin.' },
    { name: 'cust-register-email', by: 'none', bodyField: 'email', limit: 8, windowSeconds: 3600 },
  )
  @Post()
  @HttpCode(201)
  register(@Body() dto: RegisterCustomerDto) {
    return this.accounts.register(dto);
  }
}
