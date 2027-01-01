import { Module } from '@nestjs/common';
import { GeoModule } from '../geo/geo.module';
import { CustomerReviewsController } from './customer-reviews.controller';
import { PublicQuoteRequestController } from './public-quote-request.controller';
import { PublicShowcaseController } from './public-showcase.controller';
import { PublicShowcaseService } from './public-showcase.service';
import { ReviewsService } from './reviews.service';
import { ShowcaseAdminController } from './showcase-admin.controller';
import { ShowcaseAdminService } from './showcase-admin.service';
import { ShowcaseFlagsService } from './showcase-flags.service';
import { ShowcaseRequestService } from './showcase-request.service';
import { ShowcaseController } from './showcase.controller';
import { ShowcaseService } from './showcase.service';

/**
 * Vitrin: herkese açık işletme profilleri, yorum/puan ve öne çıkarma (docs/API.md › Vitrin). Tablolar (shop_profiles,
 * shop_profile_photos, shop_reviews, shop_review_reports, shop_showcase_items) yalnız merkezde yaşar; yerel sunuculara
 * eşitlenmez. LimitsService global LicensingModule'den gelir.
 */
@Module({
  imports: [GeoModule],
  controllers: [PublicShowcaseController, PublicQuoteRequestController, ShowcaseController, CustomerReviewsController, ShowcaseAdminController],
  providers: [ShowcaseFlagsService, ShowcaseService, ReviewsService, PublicShowcaseService, ShowcaseRequestService, ShowcaseAdminService],
  exports: [PublicShowcaseService],
})
export class ShowcaseModule {}
