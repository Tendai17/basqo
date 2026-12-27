-- Target after quick_matching, before marketplace_roles. Supply a single
-- verified archive record at execution via an operator-protected parameter.
set local search_path=basqo;
with original as (select $1::jsonb as x)
insert into accounts(id,auth_subject,email,name,verified,created,client,provider,onboarding)
select (x->>'id')::uuid,u.id,lower(u.email),x->>'name',true,(x->>'created')::timestamptz,
 x->'client',x->'provider',x->'onboarding'
from original join auth.users u on u.id=(x->>'auth_subject')::uuid and lower(u.email)=x->>'email'
where u.email_confirmed_at is not null;
insert into posts select (jsonb_populate_record(null::posts,$1::jsonb->'listing')).*;
insert into availability_sessions select (jsonb_populate_record(null::availability_sessions,$1::jsonb->'availability')).*;
