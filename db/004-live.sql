-- Fresh live schema only. Preview credentials must never reach these tables.
ALTER TABLE basqo.accounts ALTER COLUMN auth_subject SET NOT NULL;
ALTER TABLE basqo.accounts ADD CONSTRAINT supabase_only CHECK (hash IS NULL AND verified IS TRUE);
CREATE ROLE basqo_runtime NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE;
REVOKE ALL ON SCHEMA basqo FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA basqo TO basqo_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA basqo TO basqo_runtime;
REVOKE ALL ON basqo.outbox, basqo.tokens FROM basqo_runtime;
REVOKE UPDATE, DELETE ON basqo.audit FROM basqo_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA basqo TO basqo_runtime;
REVOKE INSERT, UPDATE, DELETE ON basqo.accounts FROM basqo_runtime;
GRANT INSERT (auth_subject,email,name,verified), UPDATE (active,client,provider,available,onboarding,preferred_portal) ON basqo.accounts TO basqo_runtime;
DO $policy$
DECLARE rel text;
BEGIN
  FOR rel IN SELECT tablename FROM pg_tables WHERE schemaname='basqo' LOOP
    EXECUTE format('ALTER TABLE basqo.%I ENABLE ROW LEVEL SECURITY', rel);
    EXECUTE format('CREATE POLICY backend_access ON basqo.%I TO basqo_runtime USING (true) WITH CHECK (true)', rel);
  END LOOP;
END
$policy$;
