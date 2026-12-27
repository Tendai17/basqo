# Basqo · Find help. Find work.

[Open Basqo on Render](https://basqo.onrender.com/) · [Portal and sign-in setup](docs/auth-setup.md)

Use email and password or an enabled [phone, Google or Facebook sign-in method](docs/authentication.md#phone-google-and-facebook). This deployment uses a separate PostgreSQL schema for real accounts. Preview credentials, codes and records are isolated. The free Render service may need a minute to wake up.

Standalone full-stack marketplace for Zimbabwe. Use Node 24 and run commands from the repository root. Deployment is manual from main.

[Database map](docs/database.md) · [Supabase setup](docs/supabase-setup.md) · [Authentication](docs/authentication.md) · [Storage](docs/storage.md) · [Security](docs/database-security.md) · [Backup and restore](docs/backup-and-restore.md)

## Services and custom skills

Browse [the catalogue](https://basqo.onrender.com/categories) by category, skill or field of work. The catalogue offers suggestions. Listings and prices come from providers. Enter a skill and select **List a service** or **Post a job** to start with that skill.

In [the provider portal](https://basqo.onrender.com/work), choose **Add or edit skills**, type a custom skill and press **Add**, then **Save public skills**. Select a saved skill to create an offer. Set the scope, price and delivery terms before publishing. If a profile draft is open, resume it to change skills there. Only publish skills you are authorized to offer. Do not put contact details into public skill names.

The catalogue and aliases live in `src/catalogue.ts`. Profiles and posts keep their existing comma-separated format. Quick jobs in Other require an explicit skill so unrelated providers do not qualify solely by selecting Other. Standard jobs remain open to all providers.

## Quick Jobs and permanent account types

[Quick Jobs](https://basqo.onrender.com/quick-jobs) takes signed-in members to their own dashboard for immediate work. [Clients](https://basqo.onrender.com/client/quick-jobs) post requests and compare private responses. [Providers](https://basqo.onrender.com/provider/quick-jobs) set availability and respond to matched requests. See the [walkthrough](docs/quick-jobs.md).

## Join from a phone

Choose **Join free**, select a portal, confirm the permanent account type and use your email address and a unique password of 10 or more characters. If asked to confirm, open the latest email in the same browser or enter its one-time code. Supabase requires a custom SMTP sender to deliver mail outside the project team. See [email configuration](docs/auth-setup.md).

1. Select **I need a service**. Choose Individual or Firm. Finish setup to reach [/hire](https://basqo.onrender.com/hire). Post a job or find providers.
2. Paste the site address into a fresh tab and register as a provider using a different verified email to respond to the first account’s job. Choose **I offer services**, complete setup and open [/work](https://basqo.onrender.com/work). For quick jobs set matching areas and skills, then go available. Use List a service to publish a package.
3. Return to the client tab. Use Inbox to open the proposal and confirm. Alternatively request a package or a custom quote from Explore. The provider confirms a package and the client accepts a quote.
4. Open Agreements. The provider starts work and submits a note. The client can request revisions or approve and review. Direct payment controls only record statements. Do not send money.
5. See /install for installation help in supported browsers.

## Local setup

Use Node 24 LTS and npm as a non-root user. The development runner includes PostgreSQL binaries via a pinned development dependency and needs npm install scripts. Run from the repository root.

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

Open http://localhost:3000. The local database listens on loopback port 55432. Records and a private key persist in .data/preview. Never commit, sync or distribute .data. Build again after editing the client. Use npm start only with a configured external database, never with test verification.

For isolated tests, start another process with TEST_DB=1 PORT=3100 npm run dev after building. Use a clean checkout for fresh data. The tests target localhost:3100 and .data/test on port 55433 exclusively.

```sh
npx playwright install chromium
npm run test:migration
npm run test:platform
npm run integration
npm run browser
```

CHROMIUM can specify a system executable. Test traffic stays in the test database. /healthz checks the process. /readyz checks a real accounts query. The Docker build context is the repository root. Use docker build -t basqo . and keep all secrets outside the context. The Cloud build required mounting its network trust bundle during npm install. No certificate or key is added to the image.

## Data and access

```text
accounts ─┬─ sessions / tokens / notices / blocks
          ├─ posts (service, job, private inquiry or booking)
          │    ├─ saved
          │    ├─ offers ── orders ── reviews
          │    └─ messages ── files
          └─ reports / audit / retries
Supabase Auth → configured sender
```

| Access | Allowed |
| --- | --- |
| Visitor | Open public posts, public provider profiles, published reviews |
| Signed in | Own dashboard, profiles, verification, support requests and account actions |
| Verified client | Own jobs, package requests, inquiry and proposal decisions, approvals |
| Verified provider | Services, availability, proposals, package confirmation and delivery |
| Participants | Shared thread, private image attachments, agreement, cancellation and dispute requests |
| Support with MFA | Reports, decisions and aggregate metrics |
| Safety with MFA | Support access plus closing reported listings |
| Finance with MFA | Aggregate metrics only |
| Admin with MFA | Safety permissions and audit view |

See [tab sessions](docs/authentication.md#independent-tabs) for the X-Basqo-Tab selector. Use /api/state for the session-scoped dashboard. /api/events provides invalidation signals and polling handles disconnected clients. POST JSON uses an exact Origin, X-Basqo header and opaque HTTP-only cookie. Reuse an Idempotency-Key UUID on a retried mutation. Types, matching and allowed order transitions are in src/shared.ts. Service/job terms are JSON snapshots. Accepted work has one order per post, immutable terms and separate self-reported payment status. The API currently loads the catalogue as a single response. Add cursor pagination and a shared client/server contract before scaling.

## Deployment and rollback

See [Supabase and Render operations](docs/auth-setup.md). Keep the prior private schemas and the original BasaBloom service separate. The Phase 4.1 reset retired the prior membership and recovery workflow. Use a new, verified identity for each portal. See [backup and restore](docs/backup-and-restore.md).

## Staff provisioning

A database operator must confirm identity and choose the minimum role. Enroll a unique random Base32 TOTP secret using a trusted authenticator. Provide STAFF_ID (verified account UUID), STAFF_ROLE (support, safety, finance or admin), STAFF_SECRET, current STAFF_CODE and STAFF_REASON via a protected one-off job with migration credentials. Run npx tsx db/staff.ts and clear those secrets from the job. Existing sessions are revoked. Sign in with the Staff sign-in field and open /staff. The database stores the MFA seed under restricted database access. Add managed encryption and audit provisioning access before enabling staff access.

## Remaining release gates

- No active hosted checkout, escrow, gateway webhooks, refunds or automatic settlement. Fees stay at zero. Paynow requires merchant approval and provider-specific settlement review, callback validation and independent transaction status checks. Zimbabwe was absent from Stripe's supported country list at review. Confirm Connect and payout eligibility separately. Never infer success from a browser return. No gateway sandbox was run. See [Paynow](https://developers.paynow.co.zw/docs/paynow/paynow_api/), [Stripe](https://stripe.com/global) and [Connect](https://docs.stripe.com/connect).
- In-app notices are active. SMTP requires configuration. Device push is optional with VAPID. Digest preferences, device draft synchronization and optional AI are unavailable. Drafts are server-side. JPEG, PNG and WebP uploads are re-encoded and retained in private Supabase Storage buckets. Generated PDFs are stored as private versions.
- The staff queue supports decisions and listing closure. Full dispute resolution, finance reconciliation, account moderation, category and template tools, retention and complete user exports remain pending. Schedule recurring backup exercises and production monitoring.
- Review name, image and domain rights, local languages, privacy, acceptable use, tax, cross-border processing and Zimbabwean consumer obligations with qualified advisers. Verify accessibility and performance on real hardware. Chromium viewport tests do not verify native iOS Safari or Android installation, push or field performance.

## Quick Jobs

See [Quick Jobs operations and test steps](docs/quick-jobs.md) before rolling out a new environment.
