-- Listings keep their original key for order, negotiation and audit references.
alter table basqo.posts
 add column deleted_at timestamptz,
 add column deleted_by uuid,
 add column deletion_reason text,
 add column archived_at timestamptz,
 add column cancelled_at timestamptz,
 add column cancellation_reason text,
 add column restored_at timestamptz,
 add column purged_at timestamptz,
 add constraint post_owner_removal check (
   ((deleted_at is null and deleted_by is null) or
    (deleted_at is not null and deleted_by is not null and deleted_by=owner))
   and (num_nonnulls(deleted_at,archived_at)=0 or status in ('closed','filled'))
   and num_nonnulls(deleted_at,archived_at)<=1
   and (purged_at is null or (deleted_at is not null and terms='{}'::jsonb))
 );
create index post_retention on basqo.posts(deleted_at) where deleted_at is not null and purged_at is null;
create index listing_library on basqo.posts(owner,created desc) where purged_at is null;
create index service_dependents on basqo.posts(source) where source is not null;
alter table basqo.offers add column provider_hidden_at timestamptz,
 add constraint offer_history_only check (provider_hidden_at is null or status in ('withdrawn','declined','passed','stale','expired'));
alter table basqo.quick_drafts
 add column draft_id uuid not null unique default gen_random_uuid(),
 add column version integer not null default 1,
 add column deleted_at timestamptz,
 add column deleted_by uuid,
 add column deletion_reason text,
 add column archived_at timestamptz,
 add column restored_at timestamptz,
 add constraint draft_owner_removal check (
 ((deleted_at is null and deleted_by is null) or
 (deleted_at is not null and deleted_by is not null and deleted_by=uid)) and
 num_nonnulls(deleted_at,archived_at)<=1);
create index draft_retention on basqo.quick_drafts(deleted_at) where deleted_at is not null;

-- The API sets the actor from the verified session for this transaction only.
-- Normal worker operations (expiry, dispatch) do not change lifecycle fields.
create function basqo.check_listing_change() returns trigger language plpgsql
 set search_path='' as $$
declare actor text := current_setting('basqo.listing_actor',true);
begin
 if old.owner is distinct from new.owner or old.purged_at is not null then
   raise exception 'Immutable listing' using errcode='42501';
 end if;
 if row(new.deleted_at,new.archived_at,new.purged_at,new.restored_at,new.cancelled_at)
    is distinct from row(old.deleted_at,old.archived_at,old.purged_at,old.restored_at,old.cancelled_at) then
   if actor is distinct from old.owner::text and not
     (coalesce(actor,'')='retention' and old.deleted_at<=now()-interval '30 days' and new.purged_at is not null)
   then raise exception 'Only the owner can manage this listing' using errcode='42501'; end if;
   if exists(select from basqo.orders where post=old.id and status not in ('completed','cancelled')) then
      raise exception 'Active agreement' using errcode='23514';
   end if;
 end if;
 return new;
end $$;
revoke all on function basqo.check_listing_change() from public;
create trigger protect_listing before update on basqo.posts
 for each row execute function basqo.check_listing_change();

do $$
begin
 if exists(select from pg_roles where rolname='basqo_runtime') then
   revoke delete on basqo.posts from basqo_runtime;
   create policy manage_removed on basqo.posts as restrictive for update to basqo_runtime
    using ((deleted_at is null and archived_at is null) or owner::text=current_setting('basqo.listing_actor',true)
           or (current_setting('basqo.listing_actor',true)='retention' and deleted_at<=now()-interval '30 days'))
    with check ((deleted_at is null and archived_at is null) or owner::text=current_setting('basqo.listing_actor',true)
           or (current_setting('basqo.listing_actor',true)='retention' and purged_at is not null));
   create policy manage_drafts on basqo.quick_drafts as restrictive for all to basqo_runtime
    using (uid::text=current_setting('basqo.listing_actor',true) or
     (current_setting('basqo.listing_actor',true)='retention' and deleted_at<=now()-interval '30 days'))
    with check (uid::text=current_setting('basqo.listing_actor',true));
 end if;
end $$;

-- Keep the dashboard views private and omit items outside the marketplace.
create or replace view public.jobs with (security_invoker=true) as select id,owner,kind job_type,terms->>'title' title,terms->>'category' category,(terms->>'cents')::bigint amount_minor,currency,terms,version,status,created,expires from basqo.posts where kind in ('standard','quick')
  and deleted_at is null and archived_at is null;
create or replace view public.services with (security_invoker=true) as select id,owner,kind job_type,terms->>'title' title,terms->>'category' category,(terms->>'cents')::bigint amount_minor,currency,terms,version,status,created,expires from basqo.posts where kind='service'
  and deleted_at is null and archived_at is null;
create or replace view public.quick_job_details with (security_invoker=true) as select id,owner,kind job_type,terms->>'title' title,terms->>'category' category,(terms->>'cents')::bigint amount_minor,currency,terms,version,status,created,expires from basqo.posts where kind='quick'
  and deleted_at is null and archived_at is null;
create or replace view public.job_skills with (security_invoker=true) as select id,trim(s) skill from basqo.posts,lateral regexp_split_to_table(terms->>'skills',',') s where trim(s)<>'' and kind<>'service'
  and deleted_at is null and archived_at is null;
create or replace view public.job_location_details with (security_invoker=true) as select p.id,p.terms->>'area' area,p.terms->>'suburb' suburb,s.point from basqo.posts p left join basqo.searches s on s.post=p.id where p.kind<>'service'
  and p.deleted_at is null and p.archived_at is null;
create or replace view public.service_packages with (security_invoker=true) as select id,terms from basqo.posts where kind='service'
  and deleted_at is null and archived_at is null;
create or replace view public.saved_jobs with (security_invoker=true) as select s.* from basqo.saved s join basqo.posts p on p.id=s.post where p.kind<>'service'
  and p.deleted_at is null and p.archived_at is null;
create or replace view public.saved_services with (security_invoker=true) as select s.* from basqo.saved s join basqo.posts p on p.id=s.post where p.kind='service'
  and p.deleted_at is null and p.archived_at is null;
