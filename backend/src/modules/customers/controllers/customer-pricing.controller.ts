import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ShopScope } from '../../../common/shop/shop-access.decorator';
import { CustomerPricingService } from '../services/customer-pricing.service';

@ApiTags('customers')
@ApiBearerAuth()
@ShopScope('customers')
@Controller({ path: 'customers', version: '1' })
export class CustomerPricingController {
  constructor(private readonly pricing: CustomerPricingService) {}

  /** Grup liste indirimi + sadakat kademesi (teklif formu fiyatlara uygular). */
  @Get(':id/pricing-profile')
  profile(@Param('id', ParseUUIDPipe) id: string) {
    return this.pricing.profile(id);
  }
}
