-- Single authoritative records. Dashboard projections have no browser grants.
set local search_path=basqo;
create table public.account_preferences(
 account uuid primary key references accounts, chime boolean not null default false,
 buzz boolean not null default false, updated_at timestamptz not null default now());
create table public.categories(name text primary key, family text not null);
create table public.skills(category text references public.categories, name text, primary key(category,name));
create index skills_name on public.skills(lower(name));
create table public.skill_aliases(alias text primary key, canonical text not null);
create table public.media_assets(
 id uuid primary key default gen_random_uuid(), owner uuid not null references accounts,
 bucket text not null check(bucket in ('avatars','company-logos','portfolios','service-images','job-images','message-attachments','delivery-files','verification-documents','dispute-evidence','generated-documents')),
 object_key text unique not null, mime text not null check(mime in ('image/webp','application/pdf')),
 bytes integer not null check(bytes between 1 and 8388608), created_at timestamptz not null default now(),
 post uuid references posts, message uuid references messages, offer uuid references offers, order_id uuid references orders,
 version_key text, retired boolean not null default false,
 check ((bucket='generated-documents')=(mime='application/pdf')),
 check (object_key=owner::text||'/'||id::text||case when mime='application/pdf' then '.pdf' else '.webp' end));
create index media_owner on public.media_assets(owner,bucket) where not retired;
create unique index current_portrait on public.media_assets(owner,bucket) where bucket in ('avatars','company-logos') and not retired;
create index media_post on public.media_assets(post);
create index media_message on public.media_assets(message);
create index media_offer on public.media_assets(offer);
create index media_order on public.media_assets(order_id);
create unique index pdf_version on public.media_assets(owner,version_key) where version_key is not null;
alter table files alter column data drop not null, add asset uuid unique references public.media_assets,
 add constraint one_file check(num_nonnulls(asset,data)=1);
alter table references_media alter column data drop not null, add asset uuid unique references public.media_assets,
 add constraint one_reference check(num_nonnulls(asset,data)=1);
alter table orders add currency text not null default 'USD' check(currency='USD');
alter table offers add currency text not null default 'USD' check(currency='USD');
alter table posts add currency text not null default 'USD' check(currency='USD');
create table public.activity_history(
 id uuid primary key default gen_random_uuid(), post uuid not null references posts,
 order_id uuid references orders, offer uuid references offers, status text not null,
 event text not null check(event in ('jobs','orders','offers','payments')),
 created_at timestamptz not null default clock_timestamp());
create index activity_post on public.activity_history(post,created_at);
create index activity_order on public.activity_history(order_id);
create index activity_offer on public.activity_history(offer);
create function basqo.track_activity() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='orders' then
   if tg_op='INSERT' or new.status is distinct from old.status then
    insert into public.activity_history(post,order_id,event,status) values(new.post,new.id,'orders',new.status);
   end if;
   if tg_op='UPDATE' and new.payment is distinct from old.payment then
    insert into public.activity_history(post,order_id,event,status) values(new.post,new.id,'payments',new.payment);
   end if;
 elsif tg_table_name='offers' then
   insert into public.activity_history(post,offer,event,status) values(new.post,new.id,'offers',case when tg_op='UPDATE' and new.agreed is distinct from old.agreed then 'agreed' else new.status end);
 else
   insert into public.activity_history(post,event,status) values(new.id,'jobs',new.status);
 end if;
 return new;
end $$;
revoke all on function basqo.track_activity() from public;
create trigger job_log after insert or update of status on posts for each row execute function basqo.track_activity();
create trigger offer_log after insert or update of status,agreed on offers for each row execute function basqo.track_activity();
create trigger order_log after insert or update of status,payment on orders for each row execute function basqo.track_activity();
insert into public.activity_history(post,event,status,created_at) select id,'jobs',status,created from posts;
create table public.job_invitations(post uuid references posts,provider uuid references accounts,created_at timestamptz default now(),primary key(post,provider));
create index invited_professional on public.job_invitations(provider);
create table public.message_read_receipts(message uuid references messages,reader uuid references accounts,read_at timestamptz default now(),primary key(message,reader));
create index receipts_by_reader on public.message_read_receipts(reader);
create table public.review_responses(order_id uuid,author uuid,responder uuid references accounts,body text not null check(length(body) between 1 and 2000),created_at timestamptz default now(),primary key(order_id,author),foreign key(order_id,author) references reviews);
create table basqo.platform_settings(key text primary key, value jsonb not null);
create table basqo.staff_permissions(staff_role text, permission text,primary key(staff_role,permission));
insert into basqo.staff_permissions values ('admin','audit'),('finance','metrics'),('support','support'),('safety','moderation');
create table basqo.payment_events(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders, reference text not null unique,
 kind text not null check(kind in ('attempt','invoice','refund','fee','payment')),amount_minor bigint not null check(amount_minor>=0),
 currency text not null check(currency ~ '^[A-Z]{3}$'),status text not null, created_at timestamptz not null default now());
create index payment_order on basqo.payment_events(order_id);
create index post_owner on posts(owner);
create index post_category on posts((terms->>'category'),kind,status);
create index post_area on posts((terms->>'area'),status);
create index availability_window on availability_sessions(state,ends);
create index order_buyer on orders(buyer,status);
create index provider_offers on offers(provider,status);
create index notices_live on notices(uid,seen,created desc);
create index matches_post on match_events(post,provider,created);
do $$
declare t text;
begin
 foreach t in array array['public.categories','public.skills','public.skill_aliases','public.account_preferences','public.media_assets','public.activity_history','public.job_invitations','public.message_read_receipts','public.review_responses','basqo.payment_events','basqo.staff_permissions','basqo.platform_settings'] loop
   execute format('alter table %s enable row level security',t);
   execute format('revoke all on %s from public',t);
   if exists(select from pg_roles where rolname='anon') then
    execute format('revoke all on %s from anon,authenticated',t);
   end if;
   if exists(select from pg_roles where rolname='basqo_runtime') then
    execute format('create policy backend on %s to basqo_runtime using(true) with check(true)',t);
    execute format('grant select on %s to basqo_runtime',t);
   end if;
 end loop;
 if exists(select from pg_roles where rolname='basqo_runtime') then
   grant usage on schema public to basqo_runtime;
   grant insert on public.activity_history,public.media_assets,public.job_invitations,public.message_read_receipts,public.account_preferences,public.review_responses to basqo_runtime;
   grant update(retired) on public.media_assets to basqo_runtime;
   grant update(chime,buzz,updated_at) on public.account_preferences to basqo_runtime;
 end if;
end $$;
-- Dashboard views
create view public.messages with (security_invoker=true) as select * from messages;
revoke all on public.messages from public;
create view public.orders with (security_invoker=true) as select * from orders;
revoke all on public.orders from public;
create view public.reviews with (security_invoker=true) as select * from reviews;
revoke all on public.reviews from public;
create view public.agreements with (security_invoker=true) as select * from agreements;
revoke all on public.agreements from public;
create view public.notifications with (security_invoker=true) as select * from notices;
revoke all on public.notifications from public;
create view public.saved_providers with (security_invoker=true) as select * from saved_providers;
revoke all on public.saved_providers from public;
create view public.blocked_users with (security_invoker=true) as select * from blocks;
revoke all on public.blocked_users from public;
create view public.matching_candidates with (security_invoker=true) as select * from candidates;
revoke all on public.matching_candidates from public;
create view public.matching_events with (security_invoker=true) as select * from match_events;
revoke all on public.matching_events from public;
create view public.availability_sessions with (security_invoker=true) as select * from availability_sessions;
revoke all on public.availability_sessions from public;
create view public.negotiations with (security_invoker=true) as select * from offers;
revoke all on public.negotiations from public;
create view public.reports with (security_invoker=true) as select * from reports;
revoke all on public.reports from public;
create view public.audit_logs with (security_invoker=true) as select * from audit;
revoke all on public.audit_logs from public;
create view public.notification_delivery_logs with (security_invoker=true) as select * from push_queue;
revoke all on public.notification_delivery_logs from public;
create view public.notification_preferences with (security_invoker=true) as select * from public.account_preferences;
revoke all on public.notification_preferences from public;
create view public.client_profiles with (security_invoker=true) as select id,auth_subject user_id,client->>'name' display_name,client profile,created from accounts where marketplace_role='client';
revoke all on public.client_profiles from public;
create view public.provider_profiles with (security_invoker=true) as select id,auth_subject user_id,provider->>'name' display_name,provider profile,created from accounts where marketplace_role='provider';
revoke all on public.provider_profiles from public;
create view public.business_profiles with (security_invoker=true) as select id,auth_subject user_id,marketplace_role,coalesce(client,provider) profile from accounts where coalesce(client,provider)->>'type'='Firm';
revoke all on public.business_profiles from public;
create view public.account_verifications with (security_invoker=true) as select id,auth_subject user_id,marketplace_role,verified,active from accounts;
revoke all on public.account_verifications from public;
create view public.onboarding_progress with (security_invoker=true) as select id,marketplace_role,coalesce(client,provider) is not null completed,onboarding ? (marketplace_role||'Draft') has_draft from accounts;
revoke all on public.onboarding_progress from public;
create view public.user_devices with (security_invoker=true) as select uid,device,expires from sessions;
revoke all on public.user_devices from public;
create view public.staff_roles with (security_invoker=true) as select id,role from accounts where role is not null;
revoke all on public.staff_roles from public;
create view public.push_subscriptions with (security_invoker=true) as select uid,count(*) devices from push_devices group by uid;
revoke all on public.push_subscriptions from public;
create view public.jobs with (security_invoker=true) as select id,owner,kind job_type,terms->>'title' title,terms->>'category' category,(terms->>'cents')::bigint amount_minor,currency,terms,version,status,created,expires from posts where kind in ('standard','quick');
revoke all on public.jobs from public;
create view public.services with (security_invoker=true) as select id,owner,kind job_type,terms->>'title' title,terms->>'category' category,(terms->>'cents')::bigint amount_minor,currency,terms,version,status,created,expires from posts where kind='service';
revoke all on public.services from public;
create view public.quick_job_details with (security_invoker=true) as select id,owner,kind job_type,terms->>'title' title,terms->>'category' category,(terms->>'cents')::bigint amount_minor,currency,terms,version,status,created,expires from posts where kind='quick';
revoke all on public.quick_job_details from public;
create view public.provider_skills with (security_invoker=true) as select id,trim(s) skill from accounts,lateral regexp_split_to_table(provider->>'skills',',') s where trim(s)<>'';
revoke all on public.provider_skills from public;
create view public.job_skills with (security_invoker=true) as select id,trim(s) skill from posts,lateral regexp_split_to_table(terms->>'skills',',') s where trim(s)<>'' and kind<>'service';
revoke all on public.job_skills from public;
create view public.provider_qualifications with (security_invoker=true) as select id,provider->>'qualifications' qualifications from accounts where provider is not null;
revoke all on public.provider_qualifications from public;
create view public.provider_service_areas with (security_invoker=true) as select provider,settings->>'area' area,settings->>'radius' radius_km from availability_sessions;
revoke all on public.provider_service_areas from public;
create view public.provider_availability with (security_invoker=true) as select provider,state,starts,ends from availability_sessions;
revoke all on public.provider_availability from public;
create view public.job_location_details with (security_invoker=true) as select p.id,p.terms->>'area' area,p.terms->>'suburb' suburb,s.point from posts p left join searches s on s.post=p.id where p.kind<>'service';
revoke all on public.job_location_details from public;
create view public.dispatch_batches with (security_invoker=true) as select post,version,wave,count(*) recipients,min(notified) sent from candidates where notified is not null group by post,version,wave;
revoke all on public.dispatch_batches from public;
create view public.provider_responses with (security_invoker=true) as select post,provider,version,state,viewed,considering from candidates where viewed is not null or state in ('declined','offered');
revoke all on public.provider_responses from public;
create view public.proposals with (security_invoker=true) as select o.* from offers o join posts p on p.id=o.post where p.kind<>'quick';
revoke all on public.proposals from public;
create view public.quick_job_offers with (security_invoker=true) as select o.* from offers o join posts p on p.id=o.post where p.kind='quick';
revoke all on public.quick_job_offers from public;
create view public.offer_revisions with (security_invoker=true) as select o.* from offers o join posts p on p.id=o.post where p.kind='quick' and o.author is not null;
revoke all on public.offer_revisions from public;
create view public.order_status_history with (security_invoker=true) as select * from public.activity_history where event='orders';
revoke all on public.order_status_history from public;
create view public.job_status_history with (security_invoker=true) as select * from public.activity_history where event='jobs';
revoke all on public.job_status_history from public;
create view public.negotiation_events with (security_invoker=true) as select * from public.activity_history where event='offers';
revoke all on public.negotiation_events from public;
create view public.order_deliveries with (security_invoker=true) as select * from messages where kind='deliver';
revoke all on public.order_deliveries from public;
create view public.revision_requests with (security_invoker=true) as select * from messages where kind='revise';
revoke all on public.revision_requests from public;
create view public.cancellation_requests with (security_invoker=true) as select * from messages where kind='cancel';
revoke all on public.cancellation_requests from public;
create view public.dispute_messages with (security_invoker=true) as select * from messages where kind='dispute';
revoke all on public.dispute_messages from public;
create view public.conversations with (security_invoker=true) as select p.id post,p.owner client,coalesce(o.provider,p.target) provider from posts p left join orders o on o.post=p.id where o.id is not null or p.target is not null;
revoke all on public.conversations from public;
create view public.conversation_participants with (security_invoker=true) as select post,client account from public.conversations union all select post,provider from public.conversations;
revoke all on public.conversation_participants from public;
create view public.order_terms with (security_invoker=true) as select id,terms,currency from orders;
revoke all on public.order_terms from public;
create view public.payment_records with (security_invoker=true) as select id order_id,buyer,provider,(terms->>'cents')::bigint agreed_minor,currency,payment reported_status from orders;
revoke all on public.payment_records from public;
create view public.disputes with (security_invoker=true) as select * from orders where status='disputed';
revoke all on public.disputes from public;
create view public.agreement_acceptances with (security_invoker=true) as select order_id,client_accepted,provider_accepted from agreements;
revoke all on public.agreement_acceptances from public;
create view public.service_packages with (security_invoker=true) as select id,terms from posts where kind='service';
revoke all on public.service_packages from public;
create view public.saved_jobs with (security_invoker=true) as select s.* from saved s join posts p on p.id=s.post where p.kind<>'service';
revoke all on public.saved_jobs from public;
create view public.saved_services with (security_invoker=true) as select s.* from saved s join posts p on p.id=s.post where p.kind='service';
revoke all on public.saved_services from public;
create view public.avatars with (security_invoker=true) as select * from public.media_assets where bucket='avatars' and not retired;
revoke all on public.avatars from public;
create view public.company_logos with (security_invoker=true) as select * from public.media_assets where bucket='company-logos' and not retired;
revoke all on public.company_logos from public;
create view public.provider_portfolios with (security_invoker=true) as select * from public.media_assets where bucket='portfolios' and not retired;
revoke all on public.provider_portfolios from public;
create view public.service_images with (security_invoker=true) as select * from public.media_assets where bucket='service-images' and not retired;
revoke all on public.service_images from public;
create view public.job_attachments with (security_invoker=true) as select * from public.media_assets where bucket='job-images' and not retired;
revoke all on public.job_attachments from public;
create view public.message_attachments with (security_invoker=true) as select * from public.media_assets where bucket='message-attachments' and not retired;
revoke all on public.message_attachments from public;
create view public.delivery_files with (security_invoker=true) as select * from public.media_assets where bucket='delivery-files' and not retired;
revoke all on public.delivery_files from public;
create view public.verification_documents with (security_invoker=true) as select * from public.media_assets where bucket='verification-documents' and not retired;
revoke all on public.verification_documents from public;
create view public.dispute_evidence with (security_invoker=true) as select * from public.media_assets where bucket='dispute-evidence' and not retired;
revoke all on public.dispute_evidence from public;
create view public.generated_documents with (security_invoker=true) as select * from public.media_assets where bucket='generated-documents' and not retired;
revoke all on public.generated_documents from public;
create view public.project_briefs with (security_invoker=true) as select * from public.generated_documents where offer is null and order_id is null;
revoke all on public.project_briefs from public;
create view public.quotations with (security_invoker=true) as select * from public.generated_documents where offer is not null;
revoke all on public.quotations from public;
create view public.support_tickets with (security_invoker=true) as select * from reports;
revoke all on public.support_tickets from public;
create view public.moderation_actions with (security_invoker=true) as select * from audit;
revoke all on public.moderation_actions from public;

do $$ declare v text; begin
 if exists(select from pg_roles where rolname='anon') then
 for v in select viewname from pg_views where schemaname='public' and viewname=any(array['messages','orders','reviews','agreements','notifications','saved_providers','blocked_users','matching_candidates','matching_events','availability_sessions','negotiations','reports','audit_logs','notification_delivery_logs','notification_preferences','client_profiles','provider_profiles','business_profiles','account_verifications','onboarding_progress','user_devices','staff_roles','push_subscriptions','jobs','services','quick_job_details','provider_skills','job_skills','provider_qualifications','provider_service_areas','provider_availability','job_location_details','dispatch_batches','provider_responses','proposals','quick_job_offers','offer_revisions','order_status_history','job_status_history','negotiation_events','order_deliveries','revision_requests','cancellation_requests','dispute_messages','conversations','conversation_participants','order_terms','payment_records','disputes','agreement_acceptances','service_packages','saved_jobs','saved_services','avatars','company_logos','provider_portfolios','service_images','job_attachments','message_attachments','delivery_files','verification_documents','dispute_evidence','generated_documents','project_briefs','quotations','support_tickets','moderation_actions']) loop
 execute format('revoke all on public.%I from anon,authenticated',v);
 end loop;
 end if;
end $$;
