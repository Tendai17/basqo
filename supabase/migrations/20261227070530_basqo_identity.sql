-- Managed Supabase only. The auth trigger never trusts raw_user_meta_data.
create table public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
revoke all on public.profiles from public,anon,authenticated;
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated,basqo_runtime;
create policy my_identity on public.profiles for select to authenticated using(id=(select auth.uid()));
create policy server_identity on public.profiles for select to basqo_runtime using(true);
create function basqo.provision_identity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id) values(new.id) on conflict do nothing;
 return new;
end $$;
revoke all on function basqo.provision_identity() from public,authenticated,anon;
create trigger basqo_identity after insert on auth.users for each row execute function basqo.provision_identity();
insert into public.profiles(id,created_at) select id,coalesce(created_at,now()) from auth.users on conflict do nothing;
alter table basqo.accounts add constraint verified_subject foreign key(auth_subject) references public.profiles(id) on delete restrict;
alter table basqo.registration_roles add constraint signup_subject foreign key(subject) references public.profiles(id) on delete cascade;
create schema if not exists geo;
create extension if not exists postgis with schema geo;
grant usage on schema geo to basqo_runtime;
create function basqo.kilometres(a jsonb,b jsonb) returns double precision language sql immutable strict
set search_path=geo,pg_catalog as $$
 select st_distancesphere(st_setsrid(st_makepoint((a->>1)::float8,(a->>0)::float8),4326),
                         st_setsrid(st_makepoint((b->>1)::float8,(b->>0)::float8),4326))/1000
$$;
revoke all on function basqo.kilometres(jsonb,jsonb) from public;
grant execute on function basqo.kilometres(jsonb,jsonb) to basqo_runtime;
