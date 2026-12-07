import { describe, expect, it } from 'vitest';
import { databaseSearchPath, validateDatabaseSchema } from './schema.js';

describe('collector database schema', () => {
  it('uses only the dedicated schema and PostgreSQL builtins', () => {
    expect(databaseSearchPath('observe')).toBe(
      '-c search_path=observe,pg_catalog',
    );
    expect(databaseSearchPath('observe_test')).toBe(
      '-c search_path=observe_test,pg_catalog',
    );
  });
  it.each([
    'public',
    'pg_catalog',
    'information_schema',
    'pg_temp',
    'pg_custom',
    '',
    'observe,public',
    'Observe',
    'a;drop schema public',
    'a'.repeat(64),
  ])('rejects unsafe schema %j', (schema) => {
    expect(() => validateDatabaseSchema(schema)).toThrow('DATABASE_SCHEMA');
  });
});
