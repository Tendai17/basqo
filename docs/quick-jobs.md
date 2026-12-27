# Quick Jobs

Apply the [Quick Jobs migration](../supabase/migrations/20261226172854_quick_matching.sql) once as schema owner in a transaction after the existing live migrations. It targets only the basqo schema. Keep the private review database separate. The local test runner includes this migration automatically.

Apply the [account separation migration](../supabase/migrations/20261227054606_marketplace_roles.sql) next. See [account separation](auth-setup.md#account-separation) for permanent role enforcement.

## Two-account walkthrough

1. Use two tabs in the same browser and sign in separately in each. In the provider portal, complete a Photography profile with Food photography, Product photography and Photo editing. Choose Both or On-site, then set availability for Avondale, Harare. Select Photography, a 25 km radius and a minimum below USD 50. Ensure working hours cover the requested slot.
2. In the client profile open [/jobs/new/quick](https://basqo.onrender.com/jobs/new/quick). Describe photographing a restaurant menu in Avondale, apply the suggestions and check the skills. Select negotiable, USD 50 and a future start, with the response deadline earlier. Review and publish.
3. Open the provider invitation and tap Considering this job. Check the client count. Counter at USD 60 with a note. On the client, select Negotiate and send USD 55. Accept the latest terms as provider. Review and confirm as client. Both portals should show the same agreement, PDF and private chat.
4. On a different request check decline, expiry and pausing availability. Cancellation follows the existing agreement process. Search again creates a new request after both parties resolve cancellation.

Use the local test server for automated journeys. Live publication sends real invitations. Run npm run integration and npm run browser against the isolated server described in the README.

## Operations

- The application dispatches every five seconds while running. QUICK_BATCH defaults to 3, QUICK_WAVE_SECONDS to 60 and QUICK_THRESHOLD to 65 out of 100. Invitations last up to five minutes and considering lasts up to two. A revision has its own deadline capped by job expiry. PostgreSQL controls the timestamps. A sleeping free instance cannot dispatch or push until it wakes. Use an always-on service for uninterrupted dispatch.
- Required skills use exact entries, catalogue aliases and curated equivalents. Qualification text is matched against provider declarations. It does not certify credentials. Experience uses completed jobs in the category. Rating is included after five reviews. The session controls working hours in CAT.
- Optional location uses a rounded grid or selected town centres and straight-line distance. Without both points it uses the stated service area. No route ETA is inferred. The provider supplies ETA. The optional map loads OpenStreetMap tiles on demand. Review tile usage policy and capacity before scaling.
- In-app notices use authenticated event streams and polling. For optional background Web Push set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT in the Render secret settings. Use an operator-controlled key pair and a mailto or HTTPS contact. Never put the private key in client code. Enable alerts on the device under Account. Push payloads hold only a notice identifier. Sound and vibration depend on browser permissions and device support.
- Monitor open search volume, query latency and storage for private attachments. The worker currently rechecks active providers against each open job. Test sustained load before enlarging the service area.
