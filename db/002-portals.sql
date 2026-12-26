-- Additive upgrade. Apply to the selected schema, never the legacy app.
ALTER TABLE basqo.accounts
  ADD COLUMN IF NOT EXISTS onboarding jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS preferred_portal text CHECK (preferred_portal IN ('client','provider'));
