import { Module } from '@nestjs/common';
import { RateLimitingModule } from '../rate-limiting/rate-limiting.module.js';
import { BrowserIngestController } from './browser-ingest.controller.js';
import { BrowserIngestService } from './browser-ingest.service.js';
import { BrowserRetentionService } from './browser-retention.service.js';
import { BrowserController } from './browser.controller.js';
import { BrowserRepository } from './browser.repository.js';

/** Real-user monitoring: the browser SDK's beacon and the dashboard's browser pages. */
@Module({
  imports: [RateLimitingModule],
  controllers: [BrowserIngestController, BrowserController],
  providers: [BrowserRepository, BrowserIngestService, BrowserRetentionService],
  exports: [BrowserRepository],
})
export class BrowserModule {}
