import { Module } from '@nestjs/common';
import { BrowserModule } from '../../browser/browser.module.js';
import { ScopeModule } from '../common/scope.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { LogsModule } from '../logs/logs.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import { TracesController } from './traces.controller.js';

/** Composes the requests, jobs and logs read ports; owns no storage of its own. */
@Module({
  imports: [ScopeModule, RequestsModule, JobsModule, LogsModule, BrowserModule],
  controllers: [TracesController],
})
export class TracesModule {}
