-- Source only, before the one-time move to a dedicated Supabase project.
-- No sessions, password data or Auth tokens in this snapshot.
create schema basqo_archive;
revoke all on schema basqo_archive from public,anon,authenticated,basqo_runtime;
create table basqo_archive.marketplace as
select a.id, a.auth_subject,a.email,a.name,a.created,
 s.client,s.provider,s.onboarding, to_jsonb(p) listing,to_jsonb(v) availability
from basqo.accounts a join auth.users u on u.id=a.auth_subject
join basqo.profile_separations s on a.id=s.original
join basqo.posts p on p.owner=a.id
join basqo.availability_sessions v on v.provider=a.id
where lower(u.email)=a.email and u.email_confirmed_at is not null and u.banned_until is null
and not u.is_anonymous and not u.is_sso_user and u.deleted_at is null and a.verified and a.active and a.role is null
and s.completed is null and p.kind='standard' and p.target is null
and not exists(select from auth.mfa_factors where user_id=u.id);
alter table basqo_archive.marketplace enable row level security;
revoke all on basqo_archive.marketplace from public,anon,authenticated,basqo_runtime;
do $$ begin
 if (select count(*) from basqo_archive.marketplace)<>1 or (select count(*) from basqo.accounts)<>1
 or (select count(*) from basqo.posts)<>1 or exists(select from basqo.orders)
 or exists(select from basqo.messages) or exists(select from basqo.offers)
 or exists(select from basqo.candidates) or exists(select from basqo.files)
 or exists(select from basqo.references_media) then raise exception 'Changed inventory, stop transfer'; end if;
end $$;
-- Applied as a second migration on the original project.
alter table basqo_archive.marketplace add transfer_nonce uuid not null default gen_random_uuid();
