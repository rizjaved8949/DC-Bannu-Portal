-- Direct database implementation authorized by the project owner on 14 Dec 2026.
-- Additive application schema. No changes to existing registers or Auth users.
create schema if not exists nwdcms_private;
revoke all on schema nwdcms_private from public, anon;
grant usage on schema nwdcms_private to authenticated;

create table nwdcms_private.schema_versions(version integer primary key, migration_sha256 text, applied_at timestamptz not null default now());
create table nwdcms_private.tenants (
 id uuid primary key default gen_random_uuid(), district_id uuid not null,
 kind text not null check(kind in ('district','office','school','hospital')),
 name text not null check(length(name) between 1 and 240), active boolean not null default true,
 code text, section text not null default 'Unspecified' check(section in ('Male','Female','Mixed','Unspecified')),
 sub_division text, tehsil text, location text, operational boolean,
 source_key text, external_id text, source_payload jsonb, import_id text,
 login_name text not null unique check(login_name ~ '^[a-z0-9][a-z0-9._-]{1,62}[a-z0-9]$'),
 management text not null default 'manage' check(management in ('view','manage')),
 created_at timestamptz not null default now(),
 unique(id,district_id), unique(district_id,kind,source_key), unique(district_id,external_id),
 foreign key(district_id) references nwdcms_private.tenants(id),
 check((kind='district' and id=district_id) or (kind<>'district' and id<>district_id))
);
create table nwdcms_private.profiles (
 user_id uuid primary key references auth.users(id), display_name text not null check(length(display_name) between 2 and 200),
 enabled boolean not null default false
);
create table nwdcms_private.memberships (
 user_id uuid not null references nwdcms_private.profiles(user_id), tenant_id uuid not null, district_id uuid not null,
 role_code text not null, permissions text[] not null, active boolean not null default true,
 primary key(user_id,tenant_id), foreign key(tenant_id,district_id) references nwdcms_private.tenants(id,district_id),
 check(permissions <@ array['institutions.read','institutions.manage','personnel.read','personnel.manage','attendance.read','attendance.record','attendance.correct','attendance.approve','attendance.delete','attendance.restore','reports.export','accounts.manage','assignments.manage']::text[])
);
create table nwdcms_private.assignments (
 office_id uuid not null, institution_id uuid not null, district_id uuid not null,
 permissions text[] not null, active boolean not null default true,
 primary key(office_id,institution_id),
 foreign key(office_id,district_id) references nwdcms_private.tenants(id,district_id),
 foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id),
 check(permissions <@ array['institutions.read','institutions.manage','personnel.read','personnel.manage','attendance.read','attendance.record','attendance.correct','attendance.approve','attendance.delete','attendance.restore','reports.export','accounts.manage']::text[])
);
create unique index one_active_office on nwdcms_private.assignments(institution_id) where active;
create table nwdcms_private.accounts (
 tenant_id uuid primary key references nwdcms_private.tenants(id), user_id uuid not null unique references auth.users(id),
 username text not null unique check(username ~ '^[a-z0-9][a-z0-9._-]{1,62}[a-z0-9]$'), active boolean not null default true
);
create table nwdcms_private.reservations (
 id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id),
 tenant_id uuid not null references nwdcms_private.tenants(id), operation text not null check(operation in ('create','reset','bootstrap')),
 request_id uuid not null, input jsonb not null, username text not null, display_name text not null,
 state text not null default 'reserved' check(state in ('reserved','completed')),
 auth_user_id uuid references auth.users(id), created_at timestamptz not null default now(), completed_at timestamptz,
 unique(actor_id,request_id)
);
create unique index pending_account_username on nwdcms_private.reservations(username) where operation in ('create','bootstrap') and state='reserved';
create unique index pending_account_slot on nwdcms_private.reservations(tenant_id,operation) where state='reserved';
create table nwdcms_private.operations (
 actor_id uuid not null references auth.users(id), request_id uuid not null, operation text not null, input jsonb not null, result jsonb,
 primary key(actor_id,request_id)
);
create table nwdcms_private.audit (
 id bigint generated always as identity primary key, actor_id uuid, action text not null, target_id uuid,
 reason text not null, old_value jsonb, new_value jsonb, recorded_at timestamptz not null default now()
);
create index memberships_tenant on nwdcms_private.memberships(tenant_id,user_id) where active;
create index assignments_office on nwdcms_private.assignments(office_id,institution_id) where active;
create index tenants_directory on nwdcms_private.tenants(district_id,kind,id);

create function nwdcms_private.capabilities(p_role text) returns text[] language sql immutable set search_path='' as $$
 select case when p_role='dc' then array['institutions.read','institutions.manage','personnel.read','personnel.manage','attendance.read','attendance.record','attendance.correct','attendance.approve','attendance.delete','attendance.restore','reports.export','accounts.manage','assignments.manage']
 when p_role='office_manage' then array['institutions.read','institutions.manage','personnel.read','personnel.manage','attendance.read','attendance.record','attendance.correct','attendance.approve','reports.export','accounts.manage']
 when p_role in ('office_view','institution_view') then array['institutions.read','personnel.read','attendance.read','reports.export']
 when p_role='institution_manage' then array['institutions.read','personnel.read','attendance.read','attendance.record','reports.export']
 else array[]::text[] end;
$$;
create function nwdcms_private.can_access(p_tenant uuid,p_permission text,p_managers_only boolean default false) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from nwdcms_private.profiles p
 join nwdcms_private.memberships m on m.user_id=p.user_id and m.active
 join nwdcms_private.accounts ua on ua.user_id=p.user_id and ua.active
 join nwdcms_private.tenants mt on mt.id=m.tenant_id and mt.active
 join nwdcms_private.tenants t on t.id=p_tenant and t.active and t.district_id=m.district_id
 join nwdcms_private.tenants d on d.id=t.district_id and d.kind='district' and d.active
 where p.user_id=auth.uid() and p.enabled and p_permission=any(m.permissions) and (
 (mt.kind='district' and mt.id=t.district_id) or
 (not p_managers_only and mt.kind in ('office','school','hospital') and mt.id=t.id) or
 (mt.kind='office' and t.kind in ('school','hospital') and exists(select 1 from nwdcms_private.assignments a
 where a.office_id=mt.id and a.institution_id=t.id and a.district_id=t.district_id and a.active and p_permission=any(a.permissions)))))
$$;
create function nwdcms_private.can_manage(p_tenant uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from nwdcms_private.tenants t where t.id=p_tenant and t.kind<>'district' and nwdcms_private.can_access(t.id,'accounts.manage',true));
$$;
create function nwdcms_private.require_district(p_district uuid,p_permission text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from nwdcms_private.tenants where id=p_district and kind='district')
 or not nwdcms_private.can_access(p_district,'accounts.manage',true)
 or not nwdcms_private.can_access(p_district,p_permission,true) then raise exception 'Forbidden' using errcode='42501'; end if;
end $$;
create function nwdcms_private.validate_reason(p_input jsonb) returns void language plpgsql set search_path='' as $$
begin
 if jsonb_typeof(p_input)<>'object' or length(btrim(coalesce(p_input->>'reason',''))) not between 8 and 500
 or (p_input->>'request_id')::uuid is null then raise exception 'Invalid request' using errcode='22023'; end if;
end $$;
create function nwdcms_private.prior_operation(p_operation text,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v nwdcms_private.operations;
begin
 perform nwdcms_private.validate_reason(p_input);
 if auth.uid() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||(p_input->>'request_id'),0));
 select * into v from nwdcms_private.operations where actor_id=auth.uid() and request_id=(p_input->>'request_id')::uuid;
 if found then
 if v.operation<>p_operation or v.input<>p_input then raise exception 'Request conflict' using errcode='23505'; end if;
 return v.result;
 end if;
 insert into nwdcms_private.operations(actor_id,request_id,operation,input) values(auth.uid(),(p_input->>'request_id')::uuid,p_operation,p_input);
 return null;
end $$;
create function nwdcms_private.finish_operation(p_input jsonb,p_result jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 update nwdcms_private.operations set result=p_result where actor_id=auth.uid() and request_id=(p_input->>'request_id')::uuid;
 return p_result;
end $$;
create function nwdcms_private.tenant_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',t.id,'district_id',t.district_id,'name',t.name,'kind',t.kind,'code',t.code,'section',t.section,
 'sub_division',t.sub_division,'tehsil',t.tehsil,'office_id',o.id,'office_name',o.name,
 'account_id',a.user_id,'username',a.username,'account_active',case when a.user_id is null then null else a.active and p.enabled end,'suggested_username',t.login_name)
 from nwdcms_private.tenants t left join nwdcms_private.accounts a on a.tenant_id=t.id
 left join nwdcms_private.profiles p on p.user_id=a.user_id
 left join nwdcms_private.assignments x on x.institution_id=t.id and x.active
 left join nwdcms_private.tenants o on o.id=x.office_id where t.id=p_id;
$$;
create function nwdcms_private.account_json(p_tenant uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('account_id',a.user_id,'tenant_id',a.tenant_id,'username',a.username,'active',a.active and p.enabled)
 from nwdcms_private.accounts a join nwdcms_private.profiles p on p.user_id=a.user_id where a.tenant_id=p_tenant;
$$;
create function nwdcms_private.reservation_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('reservation_id',r.id,'tenant',nwdcms_private.tenant_json(r.tenant_id),'username',r.username,'display_name',r.display_name,'state',r.state)
 from nwdcms_private.reservations r where r.id=p_id;
$$;

create function public.nwdcms_access_context() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_profile nwdcms_private.profiles; v_memberships jsonb; v_assignments jsonb;
begin
 select * into v_profile from nwdcms_private.profiles where user_id=auth.uid() and enabled;
 if not found then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('tenant_id',t.id,'tenant_name',left(t.name,200),'tenant_kind',t.kind,'district_id',t.district_id,'role_code',m.role_code,'permissions',m.permissions) order by t.id),'[]') into v_memberships
 from nwdcms_private.memberships m join nwdcms_private.tenants t on t.id=m.tenant_id and t.active
 join nwdcms_private.tenants d on d.id=t.district_id and d.active and d.kind='district'
 where m.user_id=auth.uid() and m.active and exists(select 1 from nwdcms_private.accounts a where a.user_id=m.user_id and a.active);
 if jsonb_array_length(v_memberships)=0 then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('office_id',a.office_id,'institution_id',a.institution_id,'district_id',a.district_id,'permissions',a.permissions) order by a.office_id,a.institution_id),'[]') into v_assignments
 from nwdcms_private.assignments a join nwdcms_private.memberships m on m.tenant_id=a.office_id and m.user_id=auth.uid() and m.active
 join nwdcms_private.tenants o on o.id=a.office_id and o.active and o.kind='office'
 join nwdcms_private.tenants t on t.id=a.institution_id and t.active
 join nwdcms_private.tenants d on d.id=a.district_id and d.active where a.active;
 return jsonb_build_object('schema_version',1,'user_id',auth.uid(),'display_name',v_profile.display_name,'enabled',true,'memberships',v_memberships,'assignments',v_assignments);
end $$;
create function public.nwdcms_managed_tenant(p_tenant_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not nwdcms_private.can_manage(p_tenant_id) then raise exception 'Forbidden' using errcode='42501'; end if;
 return nwdcms_private.tenant_json(p_tenant_id);
end $$;
create function public.nwdcms_list_managed_tenants(p_kind text,p_search text default '',p_page integer default 1,p_page_size integer default 20) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_total integer; v_rows jsonb;
begin
 if auth.uid() is null or public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_kind not in ('office','school','hospital') or p_page not between 1 and 10000 or p_page_size<>20 or length(p_search)>100 then raise exception 'Invalid directory request' using errcode='22023'; end if;
 select count(*) into v_total from nwdcms_private.tenants t where t.kind=p_kind and nwdcms_private.can_manage(t.id)
 and (p_search='' or position(lower(p_search) in lower(t.name||' '||coalesce(t.code,'')||' '||t.login_name||' '||coalesce((select a.username from nwdcms_private.accounts a where a.tenant_id=t.id),'')))>0);
 select coalesce(jsonb_agg(nwdcms_private.tenant_json(id) order by id),'[]') into v_rows from (
 select t.id from nwdcms_private.tenants t where t.kind=p_kind and nwdcms_private.can_manage(t.id)
 and (p_search='' or position(lower(p_search) in lower(t.name||' '||coalesce(t.code,'')||' '||t.login_name||' '||coalesce((select a.username from nwdcms_private.accounts a where a.tenant_id=t.id),'')))>0)
 order by t.id limit 20 offset (p_page-1)*20) q;
 return jsonb_build_object('rows',v_rows,'total',v_total,'page',p_page,'page_size',20);
end $$;
create function public.nwdcms_create_office(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_id uuid:=gen_random_uuid(); v_district uuid:=(p_input->>'district_id')::uuid; v_prior jsonb; v_result jsonb;
begin
 perform nwdcms_private.require_district(v_district,'institutions.manage');
 v_prior:=nwdcms_private.prior_operation('office',p_input); if v_prior is not null then return v_prior; end if;
 if length(btrim(p_input->>'name')) not between 3 and 200 or p_input->>'management' not in ('view','manage') then raise exception 'Invalid office' using errcode='22023'; end if;
 insert into nwdcms_private.tenants(id,district_id,kind,name,section,sub_division,management,login_name)
 values(v_id,v_district,'office',btrim(p_input->>'name'),p_input->>'section',p_input->>'sub_division',p_input->>'management','office-'||replace(v_id::text,'-',''));
 v_result:=nwdcms_private.tenant_json(v_id);
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'office.created',v_id,p_input->>'reason',v_result);
 return nwdcms_private.finish_operation(p_input,v_result);
end $$;
create function public.nwdcms_assign_institution(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_t nwdcms_private.tenants; v_o nwdcms_private.tenants; v_prior jsonb; v_old jsonb; v_permissions text[];
begin
 select * into v_t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind in ('school','hospital') and active for update;
 if not found then raise exception 'Forbidden' using errcode='42501'; end if;
 perform nwdcms_private.require_district(v_t.district_id,'assignments.manage');
 select * into v_o from nwdcms_private.tenants where id=(p_input->>'office_id')::uuid and kind='office' and active and district_id=v_t.district_id;
 if not found or p_input->>'management' not in ('view','manage') then raise exception 'Forbidden' using errcode='42501'; end if;
 v_prior:=nwdcms_private.prior_operation('assignment',p_input); if v_prior is not null then return v_prior; end if;
 v_permissions:=nwdcms_private.capabilities(case when p_input->>'management'='manage' then 'office_manage' else 'office_view' end);
 select coalesce(jsonb_agg(to_jsonb(a)),'[]') into v_old from nwdcms_private.assignments a where institution_id=v_t.id and active;
 update nwdcms_private.assignments set active=false where institution_id=v_t.id and active;
 insert into nwdcms_private.assignments(office_id,institution_id,district_id,permissions) values(v_o.id,v_t.id,v_t.district_id,v_permissions)
 on conflict(office_id,institution_id) do update set active=true,permissions=excluded.permissions;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,old_value,new_value) values(auth.uid(),'institution.assigned',v_t.id,p_input->>'reason',v_old,jsonb_build_object('office_id',v_o.id,'permissions',v_permissions));
 return nwdcms_private.finish_operation(p_input,jsonb_build_object('saved',true));
end $$;
create function public.nwdcms_import_institutions(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_district uuid:=(p_input->>'district_id')::uuid; r jsonb; v_existing nwdcms_private.tenants; v_inserted integer:=0; v_unchanged integer:=0;
begin
 perform nwdcms_private.require_district(v_district,'institutions.manage');
 if p_input->>'import_id' !~ '^[a-f0-9]{64}$' or jsonb_typeof(p_input->'records')<>'array' or jsonb_array_length(p_input->'records') not between 1 and 50 then raise exception 'Invalid import' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_district::text||'register-import',0));
 for r in select value from jsonb_array_elements(p_input->'records') loop
 if r->>'kind' not in ('school','hospital') or length(r->>'source_key') not between 1 and 100 or length(r->>'external_id') not between 1 and 100
 or length(r->>'name') not between 1 and 240 or jsonb_typeof(r->'source_record')<>'object' or jsonb_typeof(r->'operational')<>'boolean'
 or (r->>'source_serial')::integer<1 or length(r->>'source_file') not between 1 and 240 then raise exception 'Invalid source row' using errcode='22023'; end if;
 select * into v_existing from nwdcms_private.tenants where district_id=v_district and kind=r->>'kind' and source_key=r->>'source_key';
 if found then
 if v_existing.source_payload is distinct from r then raise exception 'Source conflict; reconcile existing record' using errcode='23505'; end if;
 v_unchanged:=v_unchanged+1;
 else
 insert into nwdcms_private.tenants(district_id,kind,name,code,section,sub_division,tehsil,location,operational,source_key,external_id,source_payload,import_id,login_name)
 values(v_district,r->>'kind',r->>'name',r->>'code',r->>'section',r->>'sub_division',r->>'tehsil',r->>'location',(r->>'operational')::boolean,r->>'source_key',r->>'external_id',r,p_input->>'import_id',r->>'username');
 v_inserted:=v_inserted+1;
 end if;
 end loop;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'register.imported',v_district,'Reviewed source register import',jsonb_build_object('import_id',p_input->>'import_id','inserted',v_inserted,'unchanged',v_unchanged));
 return jsonb_build_object('inserted',v_inserted,'unchanged',v_unchanged);
end $$;
create function nwdcms_private.prepare_account(p_input jsonb,p_operation text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_t nwdcms_private.tenants; v_a nwdcms_private.accounts; v_r nwdcms_private.reservations; v_username text; v_name text;
begin
 perform nwdcms_private.validate_reason(p_input);
 select * into v_t from nwdcms_private.tenants where id=(p_input->>'tenant_id')::uuid for update;
 if not found or not nwdcms_private.can_manage(v_t.id) then raise exception 'Forbidden' using errcode='42501'; end if;
 select * into v_r from nwdcms_private.reservations where actor_id=auth.uid() and request_id=(p_input->>'request_id')::uuid;
 if found then
 if v_r.operation<>p_operation or v_r.input<>p_input then raise exception 'Request conflict' using errcode='23505'; end if;
 return nwdcms_private.reservation_json(v_r.id);
 end if;
 select * into v_a from nwdcms_private.accounts where tenant_id=v_t.id;
 if p_operation='create' then
 if found then raise exception 'Account exists' using errcode='23505'; end if;
 v_username:=lower(btrim(p_input->>'username')); v_name:=btrim(p_input->>'display_name');
 if v_username !~ '^[a-z0-9][a-z0-9._-]{1,62}[a-z0-9]$' or length(v_name) not between 2 and 200 or v_username is null or v_name is null then raise exception 'Invalid account' using errcode='22023'; end if;
 if exists(select 1 from nwdcms_private.accounts where username=v_username) or exists(select 1 from nwdcms_private.tenants where login_name=v_username and id<>v_t.id) then raise exception 'Username reserved' using errcode='23505'; end if;
 else
 if not found then raise exception 'No account' using errcode='22023'; end if;
 v_username:=v_a.username;
 select display_name into v_name from nwdcms_private.profiles where user_id=v_a.user_id;
 end if;
 insert into nwdcms_private.reservations(actor_id,tenant_id,operation,request_id,input,username,display_name,auth_user_id)
 values(auth.uid(),v_t.id,p_operation,(p_input->>'request_id')::uuid,p_input,v_username,v_name,v_a.user_id) returning * into v_r;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'account.'||p_operation||'.prepared',v_t.id,p_input->>'reason',jsonb_build_object('reservation_id',v_r.id,'username',v_username));
 return nwdcms_private.reservation_json(v_r.id);
end $$;
create function public.nwdcms_prepare_account_creation(p_input jsonb) returns jsonb language sql security definer set search_path='' as $$ select nwdcms_private.prepare_account(p_input,'create'); $$;
create function public.nwdcms_prepare_password_reset(p_input jsonb) returns jsonb language sql security definer set search_path='' as $$ select nwdcms_private.prepare_account(p_input,'reset'); $$;
create function nwdcms_private.activate_account(p_reservation uuid,p_user uuid,p_bootstrap boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare r nwdcms_private.reservations; t nwdcms_private.tenants; v_role text; v_auth auth.users;
begin
 select * into r from nwdcms_private.reservations where id=p_reservation for update;
 if not found then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_bootstrap then
 if auth.role() is distinct from 'service_role' or r.operation<>'bootstrap' then raise exception 'Forbidden' using errcode='42501'; end if;
 elsif r.actor_id is distinct from auth.uid() or r.operation<>'create' or not nwdcms_private.can_manage(r.tenant_id) then raise exception 'Forbidden' using errcode='42501'; end if;
 if r.state='completed' then
 if r.auth_user_id is distinct from p_user then raise exception 'Conflicting completion' using errcode='23505'; end if;
 return nwdcms_private.account_json(r.tenant_id);
 end if;
 if r.created_at < now()-interval '30 minutes' then raise exception 'Reservation expired; administrator reconciliation required' using errcode='22023'; end if;
 select * into v_auth from auth.users where id=p_user;
 if not found or v_auth.email is distinct from r.username||'@accounts.nwdconnect.invalid' or v_auth.email_confirmed_at is null
 or (v_auth.raw_app_meta_data->>case when p_bootstrap then 'nwdcms_bootstrap' else 'nwdcms_reservation' end) is distinct from r.id::text
 or exists(select 1 from nwdcms_private.accounts where user_id=p_user) then raise exception 'Auth identity mismatch' using errcode='42501'; end if;
 select * into t from nwdcms_private.tenants where id=r.tenant_id and active for update;
 if not found then raise exception 'Forbidden' using errcode='42501'; end if;
 v_role:=case when p_bootstrap and t.kind='district' then 'dc' when t.kind='office' then 'office_'||t.management when t.kind in ('school','hospital') then 'institution_manage' else null end;
 if v_role is null then raise exception 'Invalid role target' using errcode='42501'; end if;
 insert into nwdcms_private.profiles(user_id,display_name,enabled) values(p_user,r.display_name,true);
 insert into nwdcms_private.accounts(tenant_id,user_id,username,active) values(t.id,p_user,r.username,true);
 insert into nwdcms_private.memberships(user_id,tenant_id,district_id,role_code,permissions) values(p_user,t.id,t.district_id,v_role,nwdcms_private.capabilities(v_role));
 update nwdcms_private.reservations set state='completed',auth_user_id=p_user,completed_at=now() where id=r.id;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(r.actor_id,'account.created',t.id,r.input->>'reason',jsonb_build_object('account_id',p_user,'username',r.username,'reservation_id',r.id));
 return nwdcms_private.account_json(t.id);
end $$;
create function public.nwdcms_complete_account_creation(p_reservation_id uuid,p_auth_user_id uuid) returns jsonb language sql security definer set search_path='' as $$ select nwdcms_private.activate_account(p_reservation_id,p_auth_user_id,false); $$;
create function public.nwdcms_complete_password_reset(p_reservation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r nwdcms_private.reservations;
begin
 select * into r from nwdcms_private.reservations where id=p_reservation_id for update;
 if not found or r.actor_id is distinct from auth.uid() or r.operation<>'reset' or not nwdcms_private.can_manage(r.tenant_id) then raise exception 'Forbidden' using errcode='42501'; end if;
 if r.state='completed' then return nwdcms_private.account_json(r.tenant_id); end if;
 if r.created_at<now()-interval '30 minutes' or not exists(select 1 from auth.users where id=r.auth_user_id and raw_app_meta_data->>'nwdcms_password_reset'=r.id::text and updated_at>=r.created_at) then raise exception 'Auth reset not confirmed' using errcode='42501'; end if;
 update nwdcms_private.reservations set state='completed',completed_at=now() where id=r.id;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'account.password_reset',r.tenant_id,r.input->>'reason',jsonb_build_object('reservation_id',r.id));
 return nwdcms_private.account_json(r.tenant_id);
end $$;
create function public.nwdcms_set_account_active(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_t uuid:=(p_input->>'tenant_id')::uuid; v_a nwdcms_private.accounts; v_prior jsonb; v_old jsonb; v_result jsonb;
begin
 if not nwdcms_private.can_manage(v_t) then raise exception 'Forbidden' using errcode='42501'; end if;
 v_prior:=nwdcms_private.prior_operation('status',p_input); if v_prior is not null then return v_prior; end if;
 if jsonb_typeof(p_input->'active')<>'boolean' then raise exception 'Invalid activation' using errcode='22023'; end if;
 select * into v_a from nwdcms_private.accounts where tenant_id=v_t for update;
 if not found then raise exception 'No account' using errcode='22023'; end if;
 v_old:=nwdcms_private.account_json(v_t);
 update nwdcms_private.accounts set active=(p_input->>'active')::boolean where tenant_id=v_t;
 update nwdcms_private.profiles set enabled=(p_input->>'active')::boolean where user_id=v_a.user_id;
 -- Memberships and assignments are preserved; activation never invents a scope.
 v_result:=nwdcms_private.account_json(v_t);
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,old_value,new_value) values(auth.uid(),'account.activation_changed',v_t,p_input->>'reason',v_old,v_result);
 return nwdcms_private.finish_operation(p_input,v_result);
end $$;
create function public.nwdcms_prepare_dc_bootstrap(p_username text,p_district_name text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_district uuid; v_reservation uuid; v_count integer;
begin
 if auth.role() is distinct from 'service_role' or p_username<>'nwd-dc' or p_district_name<>'North Waziristan' then raise exception 'Forbidden' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('nwdcms-dc-bootstrap',0));
 select count(*),min(id::text)::uuid into v_count,v_district from nwdcms_private.tenants where kind='district' and name=p_district_name;
 if v_count>1 then raise exception 'Ambiguous district; reconcile first'; end if;
 if v_district is null then
 v_district:=gen_random_uuid();
 insert into nwdcms_private.tenants(id,district_id,kind,name,login_name) values(v_district,v_district,'district',p_district_name,'nwd-dc');
 end if;
 if exists(select 1 from nwdcms_private.accounts where tenant_id=v_district) or exists(select 1 from nwdcms_private.reservations where operation='bootstrap') then raise exception 'Bootstrap already exists; reconcile first' using errcode='23505'; end if;
 insert into nwdcms_private.reservations(tenant_id,operation,request_id,input,username,display_name)
 values(v_district,'bootstrap',gen_random_uuid(),jsonb_build_object('reason','Initial district account bootstrap'),'nwd-dc','Deputy Commissioner') returning id into v_reservation;
 insert into nwdcms_private.audit(action,target_id,reason,new_value) values('bootstrap.prepared',v_district,'Initial district account bootstrap',jsonb_build_object('reservation_id',v_reservation));
 return jsonb_build_object('reservation_id',v_reservation,'district_id',v_district,'username','nwd-dc','state','reserved');
end $$;
create function public.nwdcms_complete_dc_bootstrap(p_reservation_id uuid,p_auth_user_id uuid) returns jsonb language sql security definer set search_path='' as $$ select nwdcms_private.activate_account(p_reservation_id,p_auth_user_id,true); $$;

-- Authenticated table reads remain isolated even outside the RPCs. No direct writes.
alter table nwdcms_private.schema_versions enable row level security;
alter table nwdcms_private.tenants enable row level security;
alter table nwdcms_private.profiles enable row level security;
alter table nwdcms_private.memberships enable row level security;
alter table nwdcms_private.assignments enable row level security;
alter table nwdcms_private.accounts enable row level security;
alter table nwdcms_private.reservations enable row level security;
alter table nwdcms_private.operations enable row level security;
alter table nwdcms_private.audit enable row level security;
revoke all on all tables in schema nwdcms_private from public,anon,authenticated;
revoke all on all sequences in schema nwdcms_private from public,anon,authenticated;
grant select on nwdcms_private.tenants,nwdcms_private.profiles,nwdcms_private.memberships,nwdcms_private.assignments to authenticated;
create policy tenant_read on nwdcms_private.tenants for select to authenticated using(nwdcms_private.can_access(id,'institutions.read'));
create policy own_profile on nwdcms_private.profiles for select to authenticated using(user_id=auth.uid() and enabled);
create policy own_membership on nwdcms_private.memberships for select to authenticated using(user_id=auth.uid() and active and nwdcms_private.can_access(tenant_id,'institutions.read'));
create policy assigned_read on nwdcms_private.assignments for select to authenticated using(active and nwdcms_private.can_access(institution_id,'institutions.read'));
-- An append-only audit cannot be modified even accidentally by an application RPC.
create function nwdcms_private.immutable_audit() returns trigger language plpgsql set search_path='' as $$ begin raise exception 'Audit is immutable' using errcode='42501'; end $$;
create trigger audit_immutable before update or delete on nwdcms_private.audit for each row execute function nwdcms_private.immutable_audit();
revoke all on all functions in schema nwdcms_private from public,anon,authenticated,service_role;
grant execute on function nwdcms_private.can_access(uuid,text,boolean) to authenticated;
-- Limit revocation to our functions; leave all pre-existing application functions intact.
do $$ declare r record; begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'nwdcms\_%' escape '\' loop
 execute format('revoke all on function %s from public, anon, authenticated, service_role',r.signature);
 if r.signature::text like '%nwdcms_prepare_dc_bootstrap%' or r.signature::text like '%nwdcms_complete_dc_bootstrap%' then
 execute format('grant execute on function %s to service_role',r.signature);
 else execute format('grant execute on function %s to authenticated',r.signature); end if;
 end loop;
end $$;
insert into nwdcms_private.schema_versions(version) values(1);
notify pgrst,'reload schema';
