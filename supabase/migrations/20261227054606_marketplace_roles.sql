-- Apply once, in one transaction. Pending identities have no marketplace
-- privileges. Never infer a role from a legacy portal preference.
SET LOCAL search_path=basqo;
LOCK TABLE accounts,posts,offers,orders,messages,availability_sessions IN SHARE ROW EXCLUSIVE MODE;

-- Owner-only snapshots of every field that the separation flow can change.
CREATE TABLE account_backup_31 AS
 SELECT id,client,provider,onboarding,preferred_portal,available FROM accounts;
CREATE TABLE availability_backup_31 AS SELECT * FROM availability_sessions;
ALTER TABLE availability_backup_31 ENABLE ROW LEVEL SECURITY;
CREATE TABLE ownership_backup_31 AS
 SELECT id,owner,target,status,version FROM posts;
ALTER TABLE account_backup_31 ENABLE ROW LEVEL SECURITY;
ALTER TABLE ownership_backup_31 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON account_backup_31,ownership_backup_31,availability_backup_31 FROM PUBLIC;

CREATE TABLE registration_roles(subject uuid PRIMARY KEY, side text NOT NULL CHECK(side IN ('client','provider')),created timestamptz DEFAULT now());
CREATE TABLE saved_providers(uid uuid REFERENCES accounts, provider uuid REFERENCES accounts, PRIMARY KEY(uid,provider));
CREATE TABLE profile_separations(
 original uuid PRIMARY KEY REFERENCES accounts, client jsonb, provider jsonb, onboarding jsonb NOT NULL,
 destination text, keep_side text CHECK(keep_side IN ('client','provider')),
 proof text UNIQUE, expires timestamptz, claimed_by uuid UNIQUE REFERENCES accounts, completed timestamptz);
ALTER TABLE accounts ADD COLUMN marketplace_role text CHECK(marketplace_role IN ('client','provider'));
-- Only single-profile records already unambiguously belong to one side.
UPDATE accounts SET marketplace_role=case when client is not null then 'client' else 'provider' end
 WHERE (client IS NULL)<>(provider IS NULL);
INSERT INTO profile_separations(original,client,provider,onboarding)
 SELECT id,client,provider,onboarding FROM accounts WHERE marketplace_role IS NULL;

-- Never reassign an agreement or its private history as a side effect of a
-- profile split. Stop for a reviewed migration if the inventory has changed.
DO $$
BEGIN
 IF EXISTS(SELECT FROM profile_separations x WHERE
    EXISTS(SELECT FROM orders WHERE x.original IN (buyer,provider))
 OR EXISTS(SELECT FROM messages m JOIN posts p ON p.id=m.post WHERE x.original IN (p.owner,p.target,m.sender))
 OR EXISTS(SELECT FROM offers o JOIN posts p ON p.id=o.post WHERE x.original IN (p.owner,p.target,o.provider))
 OR EXISTS(SELECT FROM posts p WHERE p.target=x.original OR (p.owner=x.original AND p.kind NOT IN ('standard','service')))
 OR EXISTS(SELECT FROM candidates WHERE provider=x.original)) THEN
 RAISE EXCEPTION 'Reviewed split required for account with transactions'; END IF;
END $$;
UPDATE accounts SET client=NULL,provider=NULL,available=NULL,onboarding='{}',preferred_portal=NULL WHERE marketplace_role IS NULL;
UPDATE accounts SET preferred_portal=marketplace_role,
 onboarding=case when marketplace_role='client' then onboarding-'providerDraft'-'providerPrivate' else onboarding-'clientDraft'-'clientPrivate' end
 WHERE marketplace_role IS NOT NULL;
ALTER TABLE accounts ADD CONSTRAINT one_profile CHECK(
 (marketplace_role IS NULL AND client IS NULL AND provider IS NULL AND available IS NULL AND preferred_portal IS NULL AND onboarding='{}')
 OR (marketplace_role IS NOT NULL AND preferred_portal IS NOT DISTINCT FROM marketplace_role AND
 ((marketplace_role='client' AND provider IS NULL AND available IS NULL AND NOT (onboarding ?| array['providerPrivate','providerDraft']))
 OR (marketplace_role='provider' AND client IS NULL AND NOT (onboarding ?| array['clientPrivate','clientDraft'])))));
CREATE FUNCTION basqo.fixed_marketplace_role() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.marketplace_role IS NULL THEN RAISE EXCEPTION 'Choose an account type'; END IF;
 ELSIF OLD.marketplace_role IS DISTINCT FROM NEW.marketplace_role THEN
   IF OLD.marketplace_role IS NOT NULL OR NOT EXISTS (
     SELECT FROM basqo.profile_separations x JOIN basqo.accounts a ON a.id=x.claimed_by
     WHERE x.original=OLD.id AND x.keep_side=NEW.marketplace_role AND x.completed IS NOT NULL
     AND a.verified AND a.active AND a.email=x.destination AND a.id<>OLD.id AND a.marketplace_role<>x.keep_side
   ) THEN RAISE EXCEPTION 'Marketplace role is immutable'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fixed_marketplace_role BEFORE INSERT OR UPDATE OF marketplace_role ON accounts FOR EACH ROW EXECUTE FUNCTION basqo.fixed_marketplace_role();

CREATE FUNCTION basqo.check_sides() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE customer uuid; professional uuid;
BEGIN
 CASE TG_TABLE_NAME
 WHEN 'posts' THEN
   IF NEW.kind='service' THEN professional:=NEW.owner; ELSE customer:=NEW.owner; professional:=NEW.target; END IF;
 WHEN 'orders' THEN customer:=NEW.buyer; professional:=NEW.provider;
 WHEN 'saved_providers' THEN customer:=NEW.uid; professional:=NEW.provider;
 WHEN 'availability_sessions' THEN professional:=NEW.provider;
 ELSE
   professional:=NEW.provider;
   SELECT owner INTO STRICT customer FROM basqo.posts WHERE id=NEW.post AND kind<>'service';
 END CASE;
 IF customer IS NOT NULL AND NOT EXISTS(SELECT FROM basqo.accounts WHERE id=customer AND marketplace_role='client' AND verified AND client IS NOT NULL) THEN RAISE EXCEPTION 'Client account required'; END IF;
 IF professional IS NOT NULL AND NOT EXISTS(SELECT FROM basqo.accounts WHERE id=professional AND marketplace_role='provider' AND verified AND provider IS NOT NULL) THEN RAISE EXCEPTION 'Provider account required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER post_roles BEFORE INSERT OR UPDATE OF owner,kind,target ON posts FOR EACH ROW EXECUTE FUNCTION basqo.check_sides();
CREATE TRIGGER offer_roles BEFORE INSERT OR UPDATE OF provider,post ON offers FOR EACH ROW EXECUTE FUNCTION basqo.check_sides();
CREATE TRIGGER candidate_roles BEFORE INSERT OR UPDATE OF provider,post ON candidates FOR EACH ROW EXECUTE FUNCTION basqo.check_sides();
CREATE TRIGGER session_roles BEFORE INSERT OR UPDATE OF provider ON availability_sessions FOR EACH ROW EXECUTE FUNCTION basqo.check_sides();
CREATE TRIGGER order_roles BEFORE INSERT OR UPDATE OF provider,buyer ON orders FOR EACH ROW EXECUTE FUNCTION basqo.check_sides();
CREATE TRIGGER favorite_roles BEFORE INSERT OR UPDATE ON saved_providers FOR EACH ROW EXECUTE FUNCTION basqo.check_sides();
REVOKE ALL ON FUNCTION basqo.check_sides(),basqo.fixed_marketplace_role() FROM PUBLIC;
DO $$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['registration_roles','profile_separations','saved_providers'] LOOP
  EXECUTE format('ALTER TABLE basqo.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON basqo.%I FROM PUBLIC',rel);
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='basqo_runtime') THEN
   EXECUTE format('CREATE POLICY backend_access ON basqo.%I TO basqo_runtime USING(true) WITH CHECK(true)',rel);
  END IF;
 END LOOP;
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='basqo_runtime') THEN
  REVOKE ALL ON account_backup_31,ownership_backup_31,availability_backup_31 FROM basqo_runtime;
  GRANT INSERT(marketplace_role,preferred_portal),UPDATE(marketplace_role) ON accounts TO basqo_runtime;
  GRANT SELECT,INSERT ON registration_roles TO basqo_runtime;
  GRANT SELECT,UPDATE(destination,keep_side,proof,expires,claimed_by,completed) ON profile_separations TO basqo_runtime;
  GRANT SELECT,INSERT,DELETE ON saved_providers TO basqo_runtime;
 END IF;
END $$;
