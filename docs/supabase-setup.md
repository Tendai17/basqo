# Production setup

The dedicated Supabase project is [Basqo](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc). The React PWA uses Express on https://basqo.onrender.com. Production reads and writes only Supabase. The local runner uses an isolated PostgreSQL fixture with development-only identities. Never start local.ts on Render.

## Database installation

For a new **empty** Supabase project only, install db/001.sql, 002-portals.sql, 003-identity.sql and 004-live.sql in order as migration owner. Then apply the files under supabase/migrations in filename order in separate transactions. During the original transfer the verified snapshot was restored between quick_matching and marketplace_roles. The combined core installation is recorded as basqo_core_and_matching in the hosted history. Check migration names and the actual schema before replaying anything. Never blindly push a second copy. Adjust the deployment project identifier when creating a different environment. The catalogue seed comes from node db/seed-catalogue.mjs.

Deploy supabase/functions/basqo-files/index.js as basqo-files with gateway JWT verification off. The function authenticates each request with a single-use, server-issued ticket. Keep its Supabase-admin key in the managed function environment only. See [Storage](storage.md).

Enable login on basqo_runtime with a unique strong password using an operator secret channel. Set it on the Render service using the Environment screen. Keep the generated password out of source and shell history.

| Environment key | Purpose |
|---|---|
| NODE_ENV, BASQO_STAGE, ISOLATED_STAGING | production, live, false |
| IDENTITY_SOURCE | supabase |
| SUPABASE_URL | https://tuksaoukpzozvmgmoppc.supabase.co |
| SUPABASE_PUBLISHABLE_KEY | Active publishable key for this project |
| SUPABASE_DB_URL | TLS session pooler URI copied from Connect, port 5432 with the target project suffix, database postgres, no query options |
| LIVE_DB_PASSWORD | Credential for the restricted runtime login, substituted server-side |
| DB_CA | Supabase TLS root, including PEM delimiters |
| ORIGIN | https://basqo.onrender.com |
| SESSION_KEY | Random secret of at least 32 bytes for cookies, intent and session encryption |
| GOOGLE_ENABLED | false until the Google provider is ready |
| VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT | Optional Web Push configuration |
| MIGRATION_DB_URL | Operator tooling only. Keep it off the production service |

See [authentication](authentication.md) for redirects and mail. Render builds the Dockerfile on main manually. Deploy after testing. GET /readyz checks the private account table and validates the deployment identifier against the configured URL. Check the X-Basqo-Project header and anonymous /api/state project. /healthz alone cannot establish database connectivity. Recheck after a restart. Use [verification SQL](../db/verify.sql) to compare inventory.

For testing use the [local workflow](../README.md#local-setup) and a fresh test database. Run npm run test:platform, npm run test:migration, npm run integration and npm run browser. Run hosted email and Google tests only with separately authorized test identities in an isolated project.
