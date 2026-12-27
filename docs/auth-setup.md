# Basqo sign-in and deployment

The public site is [basqo.onrender.com](https://basqo.onrender.com/). Sign in or join as a client or provider. Use /signup/client or /signup/provider and the matching /login/client or /login/provider page. Each Supabase user UUID maps to a single permanent marketplace role. Sign out before registering a second account with a different verified email. Client and provider workspaces use the same agreements. A personal or firm profile never grants staff access.

## Supabase Auth

1. In [Sign In / Providers](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/auth/providers), enable new email/password signups. Keep Confirm email enabled for verified ownership. Never use email alone to grant access to an existing account. Basqo requires email verification. The server rejects auto-confirmed registration sessions.
2. In [URL Configuration](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/auth/url-configuration), use `https://basqo.onrender.com` as the Site URL for this project and allow `https://basqo.onrender.com/auth/callback` as an exact redirect. Preserve unrelated redirect entries. For a shared project, keep the existing Site URL and add only the exact Basqo redirect.
3. Configure [custom SMTP](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/auth/smtp) with a sender verified by its email provider, hostname, TLS port and credentials. The default sender only delivers to team members. Review rate limits before opening registration. Keep credentials in Supabase. The project uses Supabase to send confirmation and recovery mail. Render needs no SMTP key.
4. The default confirmation and password recovery link templates work with the exact redirect above. Open the latest email in the browser that made the request. Alternatively, include the code variable `{{ .Token }}` in each [template](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/auth/templates). The app accepts both. Link requests retain an encrypted, short-lived sign-in intent for 20 minutes. A reset link opens a new password form with a five-minute deadline.
5. Optional Google sign-in stays hidden until configured. Copy the redirect URI from the Supabase Google provider panel. For the standard project domain it is `https://tuksaoukpzozvmgmoppc.supabase.co/auth/v1/callback`. Register it exactly with a Google Cloud Web OAuth client and configure the consent screen. Save the credentials only in Supabase, enable the provider, then set GOOGLE_ENABLED=true in Render and deploy.

## Runtime

The existing Render service is managed directly via environment settings and deployed manually from main. The Blueprint is a template for a fresh install. Do not instantiate a second service for this deployment.

- Use the live settings in .env.example. Supply the Supabase project URL and publishable key. Never use a service-role key here. Use the HTTPS origin without trailing slash, the trusted database CA and a random SESSION_KEY of at least 32 bytes. Rotating this key invalidates all Basqo sessions.
- Use a TLS Supabase session pooler URI on port 5432 with no query options in SUPABASE_DB_URL. Live mode takes the pooler host, project suffix and database from that URI and replaces both credentials with basqo_runtime and LIVE_DB_PASSWORD. The server checks the role and schema at startup. The live schema is basqo. Preview credentials have no access to it.
- Follow [Supabase setup](supabase-setup.md) for the complete sequence. Only for a new empty database, run db/001.sql, db/002-portals.sql, db/003-identity.sql and db/004-live.sql as migration owner in order. The last migration creates a restricted NOLOGIN role. Provision its LOGIN and strong password through a secure operator session. Set the matching secret in Render. Keep the schema outside the Data API. RLS permits the application role only. Never run the fresh installer against a populated database.
- The client receives an opaque HttpOnly session cookie. The API validates Supabase sessions and stores encrypted tokens. Staff require an enrolled authenticator. Signing out everywhere removes the account's Basqo sessions and requests global Supabase logout.

## Account separation

Apply the SQL files in supabase/migrations in order, each once in a transaction as the schema owner after db/004-live.sql. Run npm run test:migration against the isolated test server first. The trial uses a temporary schema with restricted runtime permissions, simulated Supabase Auth responses and a transaction that rolls back. Keep private staging isolated.

Before applying the marketplace roles migration, inventory accounts, listings, offers, agreements, messages and candidates. The migration stops if a pending separation would involve a transaction that requires manual reconciliation. The owner-only account_backup_31, ownership_backup_31 and availability_backup_31 tables capture profile data, listings and availability before the change. Preserve these restricted snapshots until restoration and ownership have been verified. Keep them out of application exports.

Existing accounts with one profile keep that role. An unresolved legacy login has no marketplace access. Its profiles, drafts and listings are preserved. To separate two profiles, sign in with the original verified identity, choose which profile to keep, enter the other email, copy the private code and sign out. Register the opposite role using that second email. After verification, choose **Recover an existing profile** before entering any onboarding details. Confirm with the code within 30 minutes. If it expires, request another from the original login. Confirming moves the corresponding listings and provider settings, resets availability to offline and ends original sessions. Existing staff privileges never transfer.

## Rollback

Use a compatible Supabase-enabled build with the same schema. If one is unavailable, suspend traffic, preserve new writes and restore service only after reconciling account and agreement records. Do not point an earlier password-based build at the live database or reuse simulated identities. The previous private schema basqo_review and its access gate remain separate. Keep operator backups and exercise restore in isolation before future data migrations.
