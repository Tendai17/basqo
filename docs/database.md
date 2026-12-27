# Basqo data map

The production project is **tuksaoukpzozvmgmoppc**. In the [Table Editor](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/editor) choose **public** and include views. Use the private **basqo** schema for underlying operational tables. Run [db/verify.sql](../db/verify.sql) in the SQL Editor for counts, relationships, indexes, policies and bucket settings. The script returns no user content.

The application has 10 public tables, 34 private operating tables and 78 public views. Recovery data is kept separately. Views read the original records at query time. Run the application for writes so authorization, change history, matching and notifications run together.

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : provisions
  PROFILES ||--o| ACCOUNTS : verifies
  ACCOUNTS ||--o{ POSTS : owns
  ACCOUNTS ||--o| AVAILABILITY_SESSIONS : configures
  POSTS ||--o| SEARCHES : dispatches
  POSTS ||--o{ CANDIDATES : ranks
  POSTS ||--o{ OFFERS : negotiates
  POSTS ||--o{ MESSAGES : contains
  POSTS ||--o| ORDERS : fills
  ORDERS ||--o| AGREEMENTS : snapshots
  ORDERS ||--o{ REVIEWS : receives
  ACCOUNTS ||--o{ MEDIA_ASSETS : uploads
  ACCOUNTS ||--o{ NOTICES : receives
```

## Public tables

| Table | Contents |
|---|---|
| profiles | One ID and creation time per managed Auth user, including unconfirmed registrations |
| account_preferences | Sound and vibration choices per account |
| categories | Marketplace category and parent family |
| skills | Skills per category, with support for custom terms in profiles and jobs |
| skill_aliases | Spelling and synonym mappings |
| media_assets | Owner, private bucket and immutable object path, links, MIME, size, document version and retirement state |
| activity_history | Job, offer, order and direct-payment status changes with dates |
| job_invitations | Invited provider per standard job |
| message_read_receipts | First read time by participant |
| review_responses | Reserved reply per reviewed order and author |

## Private tables

| Table | Contents |
|---|---|
| accounts | Auth subject, permanent role, role-specific profile, protected drafts and staff verification fields |
| registration_roles | Permanent portal reservation, keyed by Supabase subject |
| profile_separations | Retired pairing table, inaccessible to the app |
| account_backup_31 | Restricted pre-separation profile snapshot |
| ownership_backup_31 | Restricted listing ownership snapshot |
| availability_backup_31 | Restricted availability snapshot |
| sessions | Expiring devices and encrypted Supabase session credentials |
| tokens, outbox | Legacy preview-only structures, inaccessible to the live role |
| blocks | Blocking relationships |
| posts | Jobs, services, inquiries and booking requests with versioned terms and pricing |
| saved, saved_providers | Bookmarks for posts and professionals respectively |
| availability_sessions | Working radius, times, location and availability |
| searches | Job location, dispatch timing and notification requests |
| candidates | Provider eligibility, score, distance and response window per job version |
| match_events | Historical candidate transitions |
| offers | Proposals, counteroffers, terms, expiry and assent |
| messages | Conversation text, work submissions, revisions and disputes |
| files, references_media | Message and job image references respectively. Live bytes go to Storage |
| orders | One accepted contract per post, lifecycle and self-reported payment state |
| agreements | Quick Job signed-off terms and acceptance times |
| reviews | Rating and comments per order and participant |
| notices | User inbox events and read state |
| push_devices, push_queue | Device subscriptions and notification delivery attempts |
| reports, audit | Support cases and administrative decisions |
| retries | Per-user idempotency keys and mutation results |
| staff_permissions | Reference matrix for staff functions, independently enforced by Express |
| platform_settings | Deployment identifier, currency and timezone |
| payment_events | Reserved processor references, attempts, invoices, refunds and fees. No automated payment integration is enabled |
| storage_grants | Expiring single-operation file capabilities for the Edge function |

## Editor views

| Look here | Scope |
|---|---|
| client_profiles, provider_profiles, business_profiles | Completed and pending setup by permanent role. Business means Firm on either side |
| onboarding_progress, account_verifications, user_devices, account_activity | Setup and account status without passwords or session tokens |
| services, service_packages, provider_skills, provider_service_areas, provider_availability, provider_portfolios | Listings, capabilities, published areas and images |
| jobs, job_skills, quick_job_details, matching_candidates, matching_events, dispatch_batches | Shared job rows and dispatch progress |
| proposals, negotiations, offer_revisions, negotiation_events | Individual proposals and negotiation history per version |
| conversations, messages, message_attachments, orders, agreements, order_deliveries | Participant communication and delivery records |
| payment_records, reviews, disputes, notifications | Reported status, feedback, dispute state and inbox |
| generated_documents, document_versions, project_briefs, quotations | File metadata for generated PDFs |

All money uses integer minor units and an explicit currency. The UI currently supports USD. PostgreSQL stores timestamp instants with time zone and the UI displays Africa/Harare. PostGIS computes distance when both parties provide coordinates. Town-based matching remains available without coordinates.
