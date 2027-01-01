import { Module } from '@nestjs/common';
import { PortalModule } from '../portal/portal.module';
import { QuotesModule } from '../quotes/quotes.module';
import { SettingsModule } from '../settings/settings.module';
import { ShowcaseModule } from '../showcase/showcase.module';
import { LinkPreviewController } from './link-preview.controller';
import { LinkPreviewService } from './link-preview.service';

/** Paylaşılan bağlantıların (teklif, portal, vitrin) mesajlaşma uygulamalarındaki önizlemesi. */
@Module({
  imports: [QuotesModule, PortalModule, ShowcaseModule, SettingsModule],
  controllers: [LinkPreviewController],
  providers: [LinkPreviewService],
})
export class LinkPreviewModule {}
