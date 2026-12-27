-- No client execution of the project's automatic RLS event trigger.
do $$ begin
 if to_regprocedure('public.rls_auto_enable()') is not null then
 revoke execute on function public.rls_auto_enable() from public,anon,authenticated;
 end if;
end $$;
insert into basqo.platform_settings(key,value) values('deployment','{"project":"tuksaoukpzozvmgmoppc","currency":"USD","timezone":"Africa/Harare"}');
-- The catalogue is public. Only the migration owner may change taxonomy.
do $$ declare t text; begin
 foreach t in array array['categories','skills','skill_aliases'] loop
 execute format('create policy browse on public.%I for select to anon,authenticated using(true)',t);
 execute format('grant select on public.%I to anon,authenticated',t);
 end loop;
end $$;
create view public.subcategories with (security_invoker=true) as select family as parent,name from public.categories;
create view public.portfolio_images with (security_invoker=true) as select * from public.provider_portfolios;
create view public.document_versions with (security_invoker=true) as select * from public.generated_documents;
create view public.job_applications with (security_invoker=true) as select * from public.proposals;
create view public.proposal_attachments with (security_invoker=true) as select * from public.media_assets where offer is not null;
create view public.account_activity with (security_invoker=true) as select p.owner,h.* from public.activity_history h join basqo.posts p on p.id=h.post;
create view public.support_messages with (security_invoker=true) as select id,uid,body,decision,created from basqo.reports;
create view public.payment_attempts with (security_invoker=true) as select * from basqo.payment_events where kind='attempt';
create view public.invoices with (security_invoker=true) as select * from basqo.payment_events where kind='invoice';
create view public.refunds with (security_invoker=true) as select * from basqo.payment_events where kind='refund';
create view public.platform_fees with (security_invoker=true) as select * from basqo.payment_events where kind='fee';
revoke all on public.subcategories,public.portfolio_images,public.document_versions,public.job_applications,public.proposal_attachments,public.account_activity,public.support_messages,public.payment_attempts,public.invoices,public.refunds,public.platform_fees from public,anon,authenticated;
create index payment_history on basqo.payment_events(kind,created_at);
create index account_by_role on basqo.accounts(marketplace_role,active);
create index offering_target on basqo.posts(target);
create index receipt_by_responder on public.review_responses(responder);
create index storage_ttl on basqo.storage_grants(expires);
create index media_published on public.media_assets(bucket,created_at) where not retired;
-- Bytes may never be written into a live relational row.
alter table basqo.references_media add constraint storage_reference_only check(data is null) not valid;
alter table basqo.files add constraint storage_attachment_only check(data is null) not valid;
