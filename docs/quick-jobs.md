# Quick Jobs

Apply the [Quick Jobs migration](../supabase/migrations/20261226172854_quick_matching.sql) once as schema owner in a transaction after the existing live migrations. It targets only the basqo schema. Keep the private review database separate. The local test runner includes this migration automatically.

Apply the [account separation migration](../supabase/migrations/20261227054606_marketplace_roles.sql) next. See [account separation](auth-setup.md#account-separation) for permanent role enforcement.

## Scheduling and agreements

Apply the [scheduling migration](../supabase/migrations/20261227173939_flexible_scheduling.sql) after the exclusive portal migration and before deploying the application. It adds three private tables and a security-invoker view. Existing records stay in place. The restricted backend checks identities, ownership, roles and order membership on each operation. Keep the basqo schema private.

- `basqo.quick_drafts` stores incomplete requests, including compressed references, by client and draft slot. A new request, edits and copies use separate slots. While offline, keep the tab open until it says Draft saved.
- `basqo.quick_schedules` projects deadlines, skills, budget and recurrence from posts. The API derives expiry from its clock at publication. CAT is UTC+02 year-round. Response windows and work periods use whole minutes, with an upper bound of 3,650 days. A month preset means 30 days. Monthly services follow calendar months, clamping to the last available day.
- Only appointments occupy continuous calendar slots. The provider's concurrent project limit governs project capacity. Preferred skills affect rank. Required skills remain mandatory. A provider can propose a start on flexible requests. An explicit choice to pause availability interrupts matching.
- A quote stores a plan in `offers.details`. The API checks line totals in USD cents and locks the current post and offer before hiring. Extending a search never extends a submitted quotation. A rate or range is a budgeting preference. The agreement sets one total for the full scope, including any recurring visits.
- The original schedule and milestone definitions remain part of the agreement. `basqo.service_visits` tracks up to 104 appointments per series. A pause reserves the slot. A proposed move takes effect after the other party confirms it and conflict checks pass. `basqo.project_steps` records submissions, feedback and approval. Complete visits and milestone reviews before submitting final work. No action collects payment.
- Request improvements use local editable templates. Shona and isiNdebele remain disabled pending reviewed translations. Public services and public standard jobs whose owners enable sharing have branded WhatsApp previews. The preview uses generic text and the listing link.

## Two-account walkthrough

1. Use two tabs in the same browser and sign in separately in each. In the provider portal, complete a Photography profile with Food photography, Product photography and Photo editing. Choose Both or On-site, then set availability for Avondale, Harare. Select Photography, a 25 km radius and a minimum below USD 50. Ensure working hours cover the requested slot.
2. In the client profile open [/jobs/new/quick](https://basqo.onrender.com/jobs/new/quick). Describe photographing a restaurant menu in Avondale, apply the suggestions and check the skills. Select negotiable, USD 50 and a future start, with the response deadline earlier. Review and publish.
3. Open the provider invitation and tap Considering this job. Check the client count. Counter at USD 60 with a note. On the client, select Negotiate and send USD 55. Accept the latest terms as provider. Review and confirm as client. Both portals should show the same agreement, PDF and private chat.
4. On a different request check decline, expiry and pausing availability. Cancellation follows the existing agreement process. Search again creates a new request after both parties resolve cancellation.

Use the local test server for automated journeys. Live publication sends real invitations. Run npm run integration and npm run browser against the isolated server described in the README.

## Operations

- The application dispatches every five seconds while running. QUICK_BATCH defaults to 3, QUICK_WAVE_SECONDS to 60 and QUICK_THRESHOLD to 65 out of 100. An invitation uses half the remaining search time with a five-minute minimum, capped by the search deadline. Considering lasts up to two minutes. A revision has its own deadline capped by job expiry. PostgreSQL controls the timestamps. A sleeping free instance cannot dispatch or push until it wakes. Use an always-on service for uninterrupted dispatch.
- Required skills use exact entries, catalogue aliases and curated equivalents. Qualification text is matched against provider declarations. It does not certify credentials. Experience uses completed jobs in the category. Rating is included after five reviews. The session controls working hours in CAT.
- Optional location uses a rounded grid or selected town centres and straight-line distance. Without both points it uses the stated service area. The schedule allows travel between known physical bookings using town or suburb centres and an estimated speed of 40 km/h. The provider confirms the actual route and ETA. The optional map loads OpenStreetMap tiles on demand. Review tile usage policy and capacity before scaling.
- In-app notices use authenticated event streams and polling. For optional background Web Push set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT in the Render secret settings. Use an operator-controlled key pair and a mailto or HTTPS contact. Never put the private key in client code. Enable alerts on the device under Account. Push payloads hold only a notice identifier. Sound and vibration depend on browser permissions and device support.
- Monitor open search volume, query latency and storage for private attachments. The worker currently rechecks active providers against each open job. Test sustained load before enlarging the service area.

## Managing listings

Owners can use My jobs or My services to cancel, archive or remove listings. Removing an open request closes pending offers and invitations under the same row lock used by hiring. An active agreement must go through the order cancellation process. Removing a service also closes pending requests for that service. Providers can withdraw proposals and hide their own inactive responses from their history.

Undo and Restore return listings to drafts. They never restart matching. Where the original listing belongs to a transaction, restoration creates a separate draft. Private invitations return as standard drafts without a recipient.

Recently deleted allows recovery for 30 days from deletion. The app checks on startup and hourly while running, processing up to 100 listings and 100 autosaves per pass. Recovery ends at the deadline even when the service sleeps. Permanent removal clears the listing content, retires eligible media and keeps the ID for agreements and audit records. Autosaved drafts are removed outright. Order records, payment and dispute evidence, reviews and accepted agreement files remain available.
