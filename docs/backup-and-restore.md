# Backup and restore

The source project dqrslpbsbtnfjoaneewz remains intact. The restricted basqo_archive.marketplace snapshot holds the reviewed Basqo account, separated profile data, listing and availability at transfer time. It excludes credentials and sessions. The original Supabase Auth project retains the original identity. The destination retains three owner-only snapshots from the separation migration. These targeted snapshots do not replace regular full backups.

## Before a future migration

1. Pause writes. Compare [verification counts](../db/verify.sql) and ownership with a protected backup. Use Supabase backups or an encrypted operator export, check plan retention and restore in isolation. Copy Storage objects separately using the Storage API and verify checksums. PostgreSQL backup includes metadata only.
2. Run the populated migration tests on a local fixture. Check both account separation choices, private file denial, message ownership, agreements and audit data. Confirm a restore on a separate project before switching production. Never restore preview credentials into live tables.
3. Review Auth factors, verified identities and all linked records. The one-time scripts in db/005-transfer-source.sql, db/transfer-auth.sql, db/transfer-auth.mjs and db/restore-marketplace.sql are specific to the reviewed single-account inventory. Do not replay them on live data. The provisional import function was replaced with the ordinary file handler. The only migrated email identity was verified on the original project. Credentials went directly to Supabase Auth's migration endpoint over HTTPS. No auth secrets belong in SQL literals, backups of application tables or operator logs.
4. Reconcile writes since the snapshot before release. Validate the target project reference on /readyz, grants, policy counts and an authenticated transaction on an isolated deployment. Retain both backups until ownership and file retrieval are confirmed.

## Recovery

If deployment fails before cutover, keep the previous Render deployment serving and restore its previous environment revision. After cutover, suspend writes before rollback. Back up the destination first. Restore the previous compatible application and its own environment, then reconcile new accounts, object paths, grants, orders and immutable agreement versions. Never point an older schema build at a newer database without compatibility checks. For a damaged destination, restore into an isolated project, re-provision private buckets, verify file bytes separately, redeploy the file handler and validate profile-to-Auth bindings before directing traffic there. Revoke stale sessions and rotate exposed secrets. Resume writes only after checking the counts and ownership again.
