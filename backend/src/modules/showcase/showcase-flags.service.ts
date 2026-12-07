import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CacheGroup, GLOBAL_SCOPE } from '../../common/cache/cache.groups';
import { CacheService } from '../../common/cache/cache.service';

export interface ShowcaseFlags {
  showcaseEnabled: boolean;
  reviewsEnabled: boolean;
}

/** Sistem sahibinin vitrin/yorum ana anahtarları (system_settings). Platform grubunda kısa süre önbelleğe alınır. */
@Injectable()
export class ShowcaseFlagsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly cache: CacheService,
  ) {}

  get(): Promise<ShowcaseFlags> {
    return this.cache.wrap(GLOBAL_SCOPE, CacheGroup.PLATFORM, 'showcase:flags', 30, async () => {
      const rows: { showcase_enabled: boolean | null; reviews_enabled: boolean | null }[] = await this.ds.query(
        `SELECT showcase_enabled, reviews_enabled FROM system_settings ORDER BY created_at ASC LIMIT 1`,
      );
      // Satır yoksa (ilk açılış) ya da sütun boşsa varsayılan: açık.
      return { showcaseEnabled: rows[0]?.showcase_enabled !== false, reviewsEnabled: rows[0]?.reviews_enabled !== false };
    });
  }
}
