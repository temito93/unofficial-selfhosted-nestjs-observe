import { Logger } from '@nestjs/common';
import { sql, type Kysely } from 'kysely';
import { Migrator, type MigrationProvider } from 'kysely/migration';
import { migrations } from './migrations/index.js';
import { validateDatabaseSchema } from './schema.js';

const provider: MigrationProvider = {
  getMigrations: () => Promise.resolve(migrations),
};

/** Applies pending migrations. Kysely takes an advisory lock, so concurrent instances are safe. */
export async function migrateToLatest(
  db: Kysely<any>,
  logger = new Logger('Migrator'),
  schema = 'observe',
): Promise<void> {
  validateDatabaseSchema(schema);
  // Refuse to silently start a second empty collector beside an existing public installation.
  const { rows } = await sql<{ legacy: boolean; dedicated: boolean }>`select
    to_regclass('public.kysely_migration') is not null as legacy,
    to_regclass(${schema + '.kysely_migration'}) is not null as dedicated`.execute(
    db,
  );
  if (rows[0].legacy && !rows[0].dedicated)
    throw new Error(
      'Collector tables still use public. Stop all instances and run deploy/move-public-to-observe.sql before restarting.',
    );
  const migrator = new Migrator({ db, provider, migrationTableSchema: schema });
  const { error, results } = await migrator.migrateToLatest();
  for (const result of results ?? []) {
    if (result.status === 'Success')
      logger.log(`Applied migration ${result.migrationName}`);
    if (result.status === 'Error')
      logger.error(`Migration ${result.migrationName} failed`);
  }
  if (error)
    throw error instanceof Error ? error : new Error(JSON.stringify(error));
}
