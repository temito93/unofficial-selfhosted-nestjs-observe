/** Restrict names to safe unquoted PostgreSQL identifiers and dedicated application schemas. */
export function validateDatabaseSchema(schema: string): void {
  if (
    !/^[a-z_][a-z0-9_]{0,62}$/.test(schema) ||
    schema === 'public' ||
    schema === 'information_schema' ||
    schema.startsWith('pg_')
  )
    throw new Error(
      'Invalid DATABASE_SCHEMA: use a dedicated lowercase PostgreSQL schema',
    );
}

/** Applied at connection startup to every pool connection, including worker connections. */
export function databaseSearchPath(schema: string): string {
  validateDatabaseSchema(schema);
  return `-c search_path=${schema},pg_catalog`;
}
