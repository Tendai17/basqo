-- Search terms and immutable accepted snapshots remain in posts/orders.terms.
-- Scheduling data is available to the backend only, including unfinished drafts.
create table basqo.quick_drafts (
 uid uuid references basqo.accounts(id) on delete cascade,
 slot text not null, payload jsonb not null check(jsonb_typeof(payload)='object'),
 updated timestamptz not null default now(), primary key(uid,slot)
);
create table basqo.service_visits (
 order_id uuid references basqo.orders(id), ordinal int check(ordinal>0),
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 status text not null default 'scheduled' check(status in ('scheduled','paused','cancelled','completed')),
 proposed timestamptz, proposed_by uuid references basqo.accounts(id), primary key(order_id,ordinal)
);
create index visit_by_proposer on basqo.service_visits(proposed_by);
create table basqo.project_steps (
 order_id uuid references basqo.orders(id), ordinal int check(ordinal>0), due_at timestamptz not null,
 status text not null default 'pending' check(status in ('pending','submitted','revision','approved')),
 submission text, feedback text, primary key(order_id,ordinal)
);
do $$
declare t text;
begin
 foreach t in array array['quick_drafts','service_visits','project_steps'] loop
 execute format('alter table basqo.%I enable row level security',t);
 execute format('revoke all on basqo.%I from public',t);
 if exists(select from pg_roles where rolname='basqo_runtime') then
 execute format('grant select,insert,update,delete on basqo.%I to basqo_runtime',t);
 execute format('create policy backend_access on basqo.%I for all to basqo_runtime using(true) with check(true)',t);
 end if;
 end loop;
end $$;
create view basqo.quick_schedules with (security_invoker=true) as select id,expires as response_deadline,
 terms->>'startMode' start_mode, nullif(terms->>'earliest','')::timestamptz earliest_start,
 nullif(terms->>'latest','')::timestamptz latest_start,coalesce(terms->>'durationType','Appointment') duration_type,
 (terms->>'duration')::int duration_minutes,(terms->>'deliveryMinutes')::int delivery_minutes,
 nullif(terms->>'deliveryDeadline','')::timestamptz delivery_deadline,terms->>'skills' required_skills,
 terms->>'preferred' preferred_skills,terms->>'pricing' pricing_method,terms->'cents' budget,terms->'upper' budget_max,
 terms->>'instructions' notes,terms->>'frequency' recurrence,terms->'milestones' milestones
 from basqo.posts where kind='quick';
