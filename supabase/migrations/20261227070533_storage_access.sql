-- No direct object access for browser roles. The Edge function authenticates
-- single-use capabilities granted by the application after its membership checks.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
select b,b,false,case when b='generated-documents' then 8388608 else 3145728 end,
 array[case when b='generated-documents' then 'application/pdf' else 'image/webp' end]
 from unnest(array['avatars','company-logos','portfolios','service-images','job-images','message-attachments','delivery-files','verification-documents','dispute-evidence','generated-documents']) b;
create table basqo.storage_grants(
 ticket uuid primary key default gen_random_uuid(),
 operation text not null check(operation in ('upload','sign','cleanup')),
 bucket text not null references storage.buckets(id), object_key text not null check(object_key ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|pdf)$'),
 expires timestamptz not null default clock_timestamp()+interval '40 seconds');
alter table basqo.storage_grants enable row level security;
create policy mint on basqo.storage_grants to basqo_runtime using(true) with check(true);
grant insert(operation,bucket,object_key), select(ticket,expires), delete on basqo.storage_grants to basqo_runtime;
grant usage on schema basqo to service_role;
grant select,delete on basqo.storage_grants to service_role;
create function public.redeem_basqo_ticket(proof uuid) returns table(operation text,bucket text,object_key text)
 language sql volatile security invoker set search_path='' as $$
 delete from basqo.storage_grants g where g.ticket=proof and g.expires>clock_timestamp() returning g.operation,g.bucket,g.object_key
$$;
revoke all on function public.redeem_basqo_ticket(uuid) from public,anon,authenticated;
grant execute on function public.redeem_basqo_ticket(uuid) to service_role;
