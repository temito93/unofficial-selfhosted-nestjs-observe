import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module.js';
import { BrowserModule } from './browser/browser.module.js';
import { validateEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { IngestModule } from './ingest/ingest.module.js';
import { MaintenanceModule } from './maintenance/maintenance.module.js';
import { SelfObserveModule } from './observe.js';
import { ProjectsModule } from './projects/projects.module.js';
import { SelfObserveSwitchModule } from './self-observe/self-observe.module.js';
import { StorageModule } from './storage/storage.module.js';
import { TelemetryModule } from './telemetry/telemetry.module.js';
import { WeeklyEmailModule } from './weekly-email/weekly-email.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // apps/api/.env wins over the root .env (cwd is apps/api under pnpm --filter).
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    // Before ScheduleModule: global modules shut down in reverse order, so the agent
    // still sends what cron jobs finish during shutdown.
    SelfObserveSwitchModule,
    SelfObserveModule,
    ScheduleModule.forRoot(),
    DatabaseModule,
    AuthModule,
    IngestModule,
    BrowserModule,
    ProjectsModule,
    TelemetryModule,
    StorageModule,
    MaintenanceModule,
    WeeklyEmailModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
