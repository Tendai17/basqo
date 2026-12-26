-- Additive. Run inside a transaction, on the marketplace schema only.
SET LOCAL search_path=basqo;
ALTER TABLE offers ADD COLUMN author uuid REFERENCES accounts,
 ADD COLUMN details jsonb, ADD COLUMN agreed timestamptz, ADD COLUMN warned boolean DEFAULT false;
CREATE TABLE availability_sessions (
 provider uuid PRIMARY KEY REFERENCES accounts, state text NOT NULL, starts timestamptz,
 ends timestamptz, settings jsonb NOT NULL);
CREATE TABLE searches (
 post uuid PRIMARY KEY REFERENCES posts, point jsonb, watch boolean DEFAULT false,
 wave integer NOT NULL DEFAULT 0, due timestamptz DEFAULT now());
CREATE TABLE references_media (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 post uuid REFERENCES posts, data bytea NOT NULL);
CREATE TABLE candidates (
 post uuid REFERENCES posts, version integer, provider uuid REFERENCES accounts,
 score int, reasons text[], distance int, state text NOT NULL DEFAULT 'matched',
 opted_in boolean NOT NULL DEFAULT false, changed boolean NOT NULL DEFAULT false, wave int, notified timestamptz, delivered timestamptz, viewed timestamptz,
 considering timestamptz, deadline timestamptz, PRIMARY KEY(post,version,provider));
CREATE TABLE match_events (
 post uuid REFERENCES posts, version int, provider uuid REFERENCES accounts,
 state text NOT NULL, wave int, created timestamptz DEFAULT clock_timestamp());
CREATE TABLE agreements (order_id uuid PRIMARY KEY REFERENCES orders, offer uuid UNIQUE REFERENCES offers,
 client_accepted timestamptz NOT NULL, provider_accepted timestamptz NOT NULL, snapshot jsonb NOT NULL);
CREATE TABLE push_devices (uid uuid REFERENCES accounts, endpoint text PRIMARY KEY, subscription jsonb NOT NULL);
CREATE TABLE push_queue (notice uuid PRIMARY KEY REFERENCES notices, sent timestamptz, claimed timestamptz, attempts int DEFAULT 0);
CREATE INDEX quick_queue ON candidates(provider,state);
CREATE INDEX response_window ON candidates(deadline) WHERE deadline IS NOT NULL;
CREATE INDEX live_jobs ON posts(expires) WHERE status='open' AND kind='quick';
CREATE INDEX skill_lookup ON accounts USING gin ((provider->'skills'));
CREATE INDEX current_service ON availability_sessions USING gin (settings);
CREATE INDEX session_end ON availability_sessions(ends);
CREATE INDEX history_lookup ON offers(post,provider,created);
CREATE INDEX event_lookup ON match_events(post,created);
CREATE INDEX pending_push ON push_queue(claimed) WHERE sent IS NULL;
CREATE FUNCTION basqo.record_match() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' OR NEW.state<>OLD.state THEN
  INSERT INTO basqo.match_events(post,version,provider,state,wave) VALUES(NEW.post,NEW.version,NEW.provider,NEW.state,NEW.wave);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER record_match AFTER INSERT OR UPDATE ON candidates FOR EACH ROW EXECUTE FUNCTION basqo.record_match();
CREATE FUNCTION basqo.queue_alert() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT FROM basqo.push_devices WHERE uid=NEW.uid) THEN
  INSERT INTO basqo.push_queue(notice) VALUES(NEW.id);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER queue_alert AFTER INSERT ON notices FOR EACH ROW EXECUTE FUNCTION basqo.queue_alert();
REVOKE ALL ON FUNCTION basqo.queue_alert(),basqo.record_match() FROM public;
DO $$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['availability_sessions','searches','references_media','candidates','match_events','agreements','push_devices','push_queue'] LOOP
  EXECUTE format('ALTER TABLE basqo.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON basqo.%I FROM PUBLIC',rel);
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='basqo_runtime') THEN
   EXECUTE format('GRANT SELECT,INSERT,UPDATE ON basqo.%I TO basqo_runtime',rel);
   EXECUTE format('CREATE POLICY backend_access ON basqo.%I TO basqo_runtime USING(true) WITH CHECK(true)',rel);
  END IF;
 END LOOP;
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='basqo_runtime') THEN
  REVOKE UPDATE ON match_events,agreements FROM basqo_runtime;
  GRANT DELETE ON push_devices TO basqo_runtime;
  REVOKE UPDATE ON orders FROM basqo_runtime;
  GRANT UPDATE(status,payment,revisions,cancel_by) ON orders TO basqo_runtime;
 END IF;
END $$;
INSERT INTO searches(post) SELECT id FROM posts WHERE kind='quick';
-- Keep unexpired provider sessions, with their existing service areas and modes.
INSERT INTO availability_sessions(provider,state,starts,ends,settings)
 SELECT id,'Available now',now(),available,
 jsonb_build_object('area',provider->>'area','radius',25,'categories','','remote',provider->>'mode' IN ('Remote','Both'),
 'minimum',0,'capacity',1,'from','00:00','until','24:00','days',jsonb_build_array(0,1,2,3,4,5,6))
 FROM accounts WHERE active AND verified AND provider IS NOT NULL AND available>now();
