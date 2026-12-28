import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PriceStrategy } from './entities/price-strategy.entity';
import { PriceStrategiesController } from './price-strategies.controller';
import { PriceStrategiesService } from './price-strategies.service';

/** Fiyat stratejileri: işletmenin kendi fiyat hesaplama algoritmaları (docs/FIYAT-STRATEJILERI.md). */
@Module({
  imports: [TypeOrmModule.forFeature([PriceStrategy])],
  controllers: [PriceStrategiesController],
  providers: [PriceStrategiesService],
  exports: [PriceStrategiesService],
})
export class PriceStrategiesModule {}
