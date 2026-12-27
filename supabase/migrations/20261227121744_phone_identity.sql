-- Only the private account record holds the verified sign-in number.
-- A profile contact number never confers ownership.
ALTER TABLE basqo.accounts
  ALTER COLUMN email DROP NOT NULL,
  ADD COLUMN phone text UNIQUE CHECK (phone ~ '^[+][1-9][0-9]{7,14}$'),
  ADD CONSTRAINT account_identifier CHECK (
    email IS NOT NULL OR (phone IS NOT NULL AND auth_subject IS NOT NULL AND verified IS TRUE)
  );
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='basqo_runtime') THEN
    GRANT INSERT(phone) ON basqo.accounts TO basqo_runtime;
  END IF;
END $$;
