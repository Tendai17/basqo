# Private Supabase Storage

All ten [buckets](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/storage/files) deny direct public reads. Express checks account, listing or participant access before asking the Edge function for a URL valid for 60 seconds. Never share or log these URLs. A signed link remains usable until it expires even after sign-out.

| Bucket | Access and use |
|---|---|
| avatars, company-logos | Owner upload. Public display for active published provider profiles only. Logos require a firm |
| portfolios | Provider upload and public display on the active profile |
| service-images | Listing owner upload and display on open services |
| job-images | Job owner and eligible viewers of the corresponding request |
| message-attachments, delivery-files, dispute-evidence | Conversation participants only |
| verification-documents | Owner-only images, with no automatic verification or staff access |
| generated-documents | Authorized brief, quotation and agreement exports |

JPEG, PNG and WebP inputs are decoded, rotated, resized and converted to WebP. Uploads are limited to 2 MB, with a smaller limit for job references and a 16 megapixel decoding limit. The image buckets allow only WebP up to 3 MiB. Only server-generated PDFs up to 8 MiB enter generated-documents.

Object paths contain an owner UUID and a new file UUID. Metadata and relationships live in public.media_assets. Express mints a one-use 40-second ticket bound to one operation and path. The Edge function redeems it through an atomic restricted RPC. Direct browser API calls cannot mint or redeem a ticket. The function refuses overwrites. Failed business transactions attempt to clean up new uploads. Retiring an image removes it from display while preserving metadata. Reconcile orphaned objects and retention before purging files. No production file bytes are stored on Render.
