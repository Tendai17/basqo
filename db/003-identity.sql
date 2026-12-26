-- For a separate, approved Supabase Auth environment only.
BEGIN;
ALTER TABLE basqo.accounts ADD COLUMN IF NOT EXISTS auth_subject uuid;
CREATE UNIQUE INDEX IF NOT EXISTS basqo_auth_subject ON basqo.accounts(auth_subject);
ALTER TABLE basqo.accounts ALTER COLUMN hash DROP NOT NULL;
ALTER TABLE basqo.accounts ADD CONSTRAINT identity_source CHECK (
  (hash IS NULL AND auth_subject IS NOT NULL) OR (hash IS NOT NULL AND auth_subject IS NULL)
);
ALTER TABLE basqo.sessions ADD COLUMN IF NOT EXISTS auth_tokens text;
COMMIT;
