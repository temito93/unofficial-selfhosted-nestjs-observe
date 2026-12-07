-- Default schema: observe. Replace schema qualifiers if DATABASE_SCHEMA differs.
-- Run manually in the collector database after migration 0019.
-- Replace the email, display name and salted scrypt hash before execution.
-- Never store a reusable plaintext password in this file.
BEGIN;
LOCK TABLE observe.users IN SHARE ROW EXCLUSIVE MODE;
DO $bootstrap$
DECLARE
  account_id uuid := gen_random_uuid();
  account_email text := 'temo@example.com';
  account_name text := 'Temo';
  encoded_password text := 'REPLACE_WITH_SCRYPT_HASH';
BEGIN
  IF EXISTS (SELECT 1 FROM observe.users) THEN
    RAISE EXCEPTION 'Console users already exist; bootstrap refused';
  END IF;
  IF encoded_password !~ '^scrypt\$32768\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{86}$' THEN
    RAISE EXCEPTION 'Replace the placeholder with a supported salted scrypt hash';
  END IF;
  INSERT INTO observe.users (id,email,display_name,password_hash,role,is_active,must_change_password)
  VALUES (account_id,lower(btrim(account_email)),account_name,encoded_password,'superadmin',true,true);
  INSERT INTO observe.user_audit_events (actor_id,target_user_id,action)
  VALUES (account_id,account_id,'user.bootstrap');
END;
$bootstrap$;
COMMIT;
