-- Run as the project owner. No emails, credentials, paths or message content.
select schemaname,tablename,rowsecurity from pg_tables where schemaname in ('basqo','public') order by 1,2;
select schemaname,viewname from pg_views where schemaname='public' order by 2;
select conrelid::regclass source,conname,confrelid::regclass destination,pg_get_constraintdef(oid) relationship
from pg_constraint where contype='f' and connamespace in ('public'::regnamespace,'basqo'::regnamespace) order by 1,2;
select schemaname,tablename,indexname,indexdef from pg_indexes where schemaname in ('public','basqo') order by 1,2,3;
select schemaname,tablename,policyname,cmd,roles,qual,with_check from pg_policies where schemaname in ('basqo','public','storage') order by 1,2,3;
select id,public,file_size_limit,allowed_mime_types from storage.buckets order by id;
select (select count(*) from auth.users) identities,(select count(*) from public.profiles) profiles,
 (select count(*) from public.client_profiles) clients,(select count(*) from public.provider_profiles) providers,
 (select count(*) from basqo.profile_separations where completed is null) pending_splits,
 (select count(*) from public.jobs) jobs,(select count(*) from public.services) services,
 (select count(*) from public.matching_candidates) candidates,(select count(*) from public.negotiations) offers,
 (select count(*) from public.messages) messages,(select count(*) from public.agreements) agreements,
 (select count(*) from public.orders) orders,(select count(*) from public.media_assets) assets;
