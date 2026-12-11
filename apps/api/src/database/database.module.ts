import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { databaseOptions, type Env } from '../config/env.js';
import { bootstrapSuperadmin } from './bootstrap-superadmin.js';
import { createDatabase } from './create-database.js';
import { KYSELY, type Db } from './database.types.js';
import { migrateToLatest } from './migrator.js';
import { PartitionManager } from './partition-manager.js';

/** Runs migrations on startup (unless disabled) and closes the pool on shutdown. */
@Injectable()
class DatabaseLifecycle implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Database');

  constructor(
    @Inject(KYSELY) private readonly db: Db,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get('DATABASE_MIGRATE_ON_START', { infer: true })) {
      await migrateToLatest(
        this.db,
        this.logger,
        this.config.get('DATABASE_SCHEMA', { infer: true }),
      );
    }
    await bootstrapSuperadmin(
      this.db,
      {
        email: this.config.get('BOOTSTRAP_SUPERADMIN_EMAIL', { infer: true }),
        password: this.config.get('BOOTSTRAP_SUPERADMIN_PASSWORD', {
          infer: true,
        }),
        name: this.config.get('BOOTSTRAP_SUPERADMIN_NAME', { infer: true }),
      },
      this.logger,
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: KYSELY,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): Db =>
        createDatabase(
          databaseOptions((key) => config.get(key, { infer: true })),
        ),
    },
    DatabaseLifecycle,
    PartitionManager,
  ],
  exports: [KYSELY, PartitionManager],
})
export class DatabaseModule {}
