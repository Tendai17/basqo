-- Apply only after resolving any quarantined dual memberships. No inferred roles.
lock table basqo.accounts, basqo.registration_roles in share row exclusive mode;
alter table basqo.accounts alter column marketplace_role set not null;
create unique index account_normalized_email on basqo.accounts (lower(btrim(email))) where email is not null;
alter table basqo.accounts add constraint canonical_email
  check (email is null or (length(email)>0 and email=lower(btrim(email)) and email !~ '[[:space:]]'));

-- One immutable subject/side reservation, including OAuth and SMS. Existing
-- verified_subject, signup_subject, one_profile and unique subject remain.
insert into basqo.registration_roles(subject,side)
 select auth_subject,marketplace_role from basqo.accounts where auth_subject is not null
 on conflict (subject) do nothing;
alter table basqo.registration_roles add constraint subject_side unique(subject,side);
alter table basqo.accounts add constraint permanent_registration
 foreign key(auth_subject,marketplace_role) references basqo.registration_roles(subject,side);
create or replace function basqo.fixed_marketplace_role() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.marketplace_role is distinct from new.marketplace_role or old.auth_subject is distinct from new.auth_subject) then
    raise exception 'Marketplace role and subject are immutable';
 end if;
 if tg_op='INSERT' and new.auth_subject is not null then
    insert into basqo.registration_roles(subject,side) values(new.auth_subject,new.marketplace_role)
      on conflict(subject) do nothing;
 end if;
 return new;
end $$;
create or replace trigger fixed_marketplace_role before insert or update of marketplace_role,auth_subject
 on basqo.accounts for each row execute function basqo.fixed_marketplace_role();
revoke all on function basqo.fixed_marketplace_role() from public;
do $$begin
 if exists(select from pg_roles where rolname='basqo_runtime') then
   revoke update(marketplace_role,preferred_portal) on basqo.accounts from basqo_runtime;
   revoke all on basqo.profile_separations from basqo_runtime;
   revoke update(destination,keep_side,proof,expires,claimed_by,completed) on basqo.profile_separations from basqo_runtime;
 end if;
end $$;

-- Record newly confirmed contacts only on the already bound UUID. Neither
-- profile contact fields nor user-editable metadata can link an identity.
create function basqo.confirm_linked_contact() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update basqo.accounts set
    email=coalesce(email,case when new.email_confirmed_at is not null then lower(nullif(btrim(new.email),'')) end),
    phone=coalesce(phone,case when new.phone_confirmed_at is not null then '+'||nullif(ltrim(new.phone,'+'),'') end)
  where auth_subject=new.id and active and (
    (email is null and new.email_confirmed_at is not null and nullif(btrim(new.email),'') is not null)
    or (phone is null and new.phone_confirmed_at is not null and nullif(new.phone,'') is not null)
  );
  return new;
end $$;
revoke all on function basqo.confirm_linked_contact() from public;
do $$begin
 if to_regclass('auth.users') is not null then
   create trigger basqo_link_confirmed after update of email,email_confirmed_at,phone,phone_confirmed_at
   on auth.users for each row execute function basqo.confirm_linked_contact();
 end if;
end $$;
