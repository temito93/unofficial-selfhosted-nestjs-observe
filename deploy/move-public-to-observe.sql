-- Stop ALL collector API/worker instances before running this transaction.
-- Default transition: public -> observe. Set source_schema/target_schema below
-- for a custom DATABASE_SCHEMA or to reverse the move before restarting old code.
-- Graphile owns its separate graphile_worker schema; it is not relocated.
BEGIN;
SET LOCAL lock_timeout = '10s';
DO $move$
DECLARE
  source_schema text := 'public';
  target_schema text := 'observe';
  owned_tables text[] := ARRAY[
    'weekly_email_settings',
    'weekly_email_reports',
    'weekly_email_deliveries',
    'users',
    'user_sessions',
    'user_audit_events',
    'rate_limit_buckets',
    'projects',
    'applications',
    'api_keys',
    'application_purges',
    'application_usage',
    'storage_trims',
    'update_check',
    'self_observe',
    'auth_settings',
    'services',
    'service_versions',
    'requests',
    'jobs',
    'requests_1m',
    'jobs_1m',
    'users_1h',
    'user_presence_15m',
    'span_stats_5m',
    'custom_spans',
    'error_groups',
    'error_group_culprits',
    'error_occurrences',
    'logs',
    'runtime_metrics',
    'custom_metrics',
    'profiles',
    'kysely_migration',
    'kysely_migration_lock'
  ];
  item record;
BEGIN
  IF source_schema = target_schema OR target_schema IN ('pg_catalog', 'information_schema')
     OR target_schema LIKE 'pg_%' THEN
    RAISE EXCEPTION 'Invalid schema transition';
  END IF;
  IF to_regclass(format('%I.kysely_migration', source_schema)) IS NULL THEN
    IF to_regclass(format('%I.kysely_migration', target_schema)) IS NOT NULL THEN
      RETURN; -- Already moved; safe to repeat after successful completion.
    END IF;
    RAISE EXCEPTION 'No collector migration history in source schema';
  END IF;
  EXECUTE format('LOCK TABLE %I.kysely_migration IN ACCESS EXCLUSIVE MODE', source_schema);
  EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I', target_schema);
  -- Collect only known collector tables and their actual inheritance descendants.
  -- ALTER TABLE moves owned sequences and indexes; every partition is moved too.
  FOR item IN
    WITH RECURSIVE family AS (
      SELECT c.oid, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname=source_schema AND c.relname=ANY(owned_tables) AND c.relkind IN ('r','p')
      UNION
      SELECT c.oid,c.relname FROM family f JOIN pg_inherits i ON i.inhparent=f.oid
      JOIN pg_class c ON c.oid=i.inhrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=source_schema
    ) SELECT oid,relname FROM family ORDER BY relname
  LOOP
    IF to_regclass(format('%I.%I', target_schema, item.relname)) IS NOT NULL THEN
      RAISE EXCEPTION 'Target relation already exists: %.%',target_schema,item.relname;
    END IF;
    EXECUTE format('ALTER TABLE %I.%I SET SCHEMA %I',source_schema,item.relname,target_schema);
  END LOOP;
  IF to_regprocedure(format('%I.histogram_add(integer[],integer[])',source_schema)) IS NOT NULL THEN
    EXECUTE format('ALTER FUNCTION %I.histogram_add(integer[],integer[]) SET SCHEMA %I',source_schema,target_schema);
  END IF;
END;
$move$;
COMMIT;
