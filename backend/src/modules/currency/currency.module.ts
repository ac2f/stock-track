import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ShopExchangeRate } from './entities/shop-exchange-rate.entity';
import { ExchangeRate } from './entities/exchange-rate.entity';
import { CurrencyController } from './currency.controller';
import { CurrencyService } from './currency.service';
import { ExchangeRateScheduler } from './exchange-rate.scheduler';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([ExchangeRate, ShopExchangeRate])],
  controllers: [CurrencyController],
  providers: [CurrencyService, ExchangeRateScheduler],
  exports: [CurrencyService],
})
export class CurrencyModule {}
