# Backup and restore

## Phase 4.1 recovery

The production reset was scoped to the two reviewed marketplace accounts in the dedicated Basqo project. The earlier source project was untouched. Its historical migration scripts must not be replayed. The previous dual-profile workflow has been retired.

The restricted recovery schema holds an encrypted snapshot of the pre-reset marketplace rows, the two Auth migration records and linked identity metadata, the object metadata and the original avatar bytes. The key is held separately in project Vault. Only a trusted project owner may perform recovery. Keep both the archive and Vault outside browser access and preserve them together in infrastructure backups. This is a project-local rollback copy. It does not protect against loss of the entire project.

A pre-deletion rehearsal loaded decrypted rows into temporary tables with the original column types. Counts and contents matched the locked originals. The recovered avatar passed byte length and SHA-256 checks. No Auth users were recreated and no sessions were backed up.

For an authorized recovery, restore first to an isolated instance with the pre-reset schema. Verify the checksums and recreate email identities through the supported Auth Admin migration interface, preserving UUIDs and verification state. Confirm the generated profile links. Import marketplace rows in foreign key order and restore the avatar through the Storage API. Validate access controls, object bytes, states and ownership. Never replay login sessions or expired pairing proofs. Reconcile changed identities and any dual membership before applying the exclusive portals migration. A full production failover was not performed.

## Before a future migration

1. Pause writes. Compare [verification counts](../db/verify.sql) and ownership with a protected backup. Use Supabase backups or an encrypted operator export, check plan retention and restore in isolation. Copy Storage objects separately using the Storage API and verify checksums. PostgreSQL backup includes metadata only.
2. Run the populated migration tests on a local fixture. Check both account separation choices, private file denial, message ownership, agreements and audit data. Confirm a restore on a separate project before switching production. Never restore preview credentials into live tables.
3. Review Auth factors, verified identities and all linked records. The one-time scripts in db/005-transfer-source.sql, db/transfer-auth.sql, db/transfer-auth.mjs and db/restore-marketplace.sql are specific to the reviewed single-account inventory. Do not replay them on live data. The provisional import function was replaced with the ordinary file handler. The only migrated email identity was verified on the original project. Credentials went directly to Supabase Auth's migration endpoint over HTTPS. No auth secrets belong in SQL literals, backups of application tables or operator logs.
4. Reconcile writes since the snapshot before release. Validate the target project reference on /readyz, grants, policy counts and an authenticated transaction on an isolated deployment. Retain both backups until ownership and file retrieval are confirmed.

## Recovery

If deployment fails before cutover, keep the previous Render deployment serving and restore its previous environment revision. After cutover, suspend writes before rollback. Back up the destination first. Restore the previous compatible application and its own environment, then reconcile new accounts, object paths, grants, orders and immutable agreement versions. Never point an older schema build at a newer database without compatibility checks. For a damaged destination, restore into an isolated project, re-provision private buckets, verify file bytes separately, redeploy the file handler and validate profile-to-Auth bindings before directing traffic there. Revoke stale sessions and rotate exposed secrets. Resume writes only after checking the counts and ownership again.
