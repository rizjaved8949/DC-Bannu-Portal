-- Management-only Admin/Officers; institution-owned operations and complete profiles.
-- Existing source payloads, Auth identities, attendance snapshots and history are retained.
create or replace function nwdcms_private.capabilities(p_role text) returns text[] language sql immutable set search_path='' as $$
 select case when p_role='dc' then array['institutions.read','institutions.manage','personnel.read','attendance.read','reports.export','accounts.manage','assignments.manage']
 when p_role='office_manage' then array['institutions.read','institutions.manage','personnel.read','attendance.read','reports.export','accounts.manage','designations.manage','messages.manage']
 when p_role in ('office_view','institution_view') then array['institutions.read','personnel.read','attendance.read','reports.export']
 when p_role='institution_manage' then array['institutions.read','personnel.read','personnel.manage','attendance.read','attendance.record','attendance.correct','attendance.delete','attendance.restore','reports.export','messages.submit'] else array[]::text[] end;
$$;
do $$declare r record;t text;begin
 for t in select unnest(array['memberships','assignments']) loop
  for r in select conname from pg_constraint where conrelid=format('nwdcms_private.%I',t)::regclass and contype='c' and pg_get_constraintdef(oid) like '%permissions%' loop
   execute format('alter table nwdcms_private.%I drop constraint %I',t,r.conname);
  end loop;
  execute format('alter table nwdcms_private.%I add constraint permitted_capabilities check(permissions <@ array[''institutions.read'',''institutions.manage'',''personnel.read'',''personnel.manage'',''attendance.read'',''attendance.record'',''attendance.correct'',''attendance.approve'',''attendance.delete'',''attendance.restore'',''reports.export'',''accounts.manage'',''assignments.manage'',''designations.manage'',''messages.submit'',''messages.manage'']::text[])',t);
 end loop;
end $$;
update nwdcms_private.memberships set permissions=nwdcms_private.capabilities(role_code);
update nwdcms_private.assignments set permissions=nwdcms_private.capabilities(case when 'institutions.manage'=any(permissions) then 'office_manage' else 'office_view' end);

create or replace function nwdcms_private.can_access(p_tenant uuid,p_permission text,p_managers_only boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from nwdcms_private.profiles p
 join nwdcms_private.memberships m on m.user_id=p.user_id and m.active
 join nwdcms_private.accounts ua on ua.user_id=p.user_id and ua.active
 join nwdcms_private.tenants mt on mt.id=m.tenant_id and mt.active
 join nwdcms_private.tenants t on t.id=p_tenant and t.active and t.district_id=m.district_id
 join nwdcms_private.tenants d on d.id=t.district_id and d.kind='district' and d.active
 where p.user_id=auth.uid() and p.enabled and p_permission=any(m.permissions) and p_permission=any(nwdcms_private.capabilities(m.role_code))
 and (p_permission not in ('personnel.manage','attendance.record','attendance.correct','attendance.delete','attendance.restore','attendance.approve','messages.submit') or (mt.kind in ('school','hospital') and mt.id=t.id))
 and (p_permission not in ('designations.manage','messages.manage') or mt.kind='office')
 and ((mt.kind='district' and mt.id=t.district_id) or
 (not p_managers_only and mt.kind in ('office','school','hospital') and mt.id=t.id) or
 (mt.kind='office' and t.kind in ('school','hospital') and exists(select 1 from nwdcms_private.assignments a where a.office_id=mt.id and a.institution_id=t.id and a.district_id=t.district_id and a.active and p_permission=any(a.permissions)))))
$$;

create table nwdcms_private.designation_defaults(
 id uuid primary key default gen_random_uuid(),kind text not null check(kind in ('school','hospital')),
 name text not null,category_name text not null,attendance_category text not null,
 unique(kind,name)
);
insert into nwdcms_private.designation_defaults(kind,name,category_name,attendance_category) values
 ('school','Head Teacher','Teaching staff','teacher'),('school','Teacher','Teaching staff','teacher'),
 ('school','Subject Specialist','Teaching staff','teacher'),('school','Clerk','Administrative staff','school_support'),
 ('school','Lab Assistant','Support staff','school_support'),('school','Security Guard','Support staff','school_support'),('school','Support Worker','Support staff','school_support'),
 ('hospital','Medical Officer','Doctors','doctor'),('hospital','Specialist','Doctors','doctor'),
 ('hospital','Nurse','Nursing staff','nurse'),('hospital','Lady Health Visitor','Nursing staff','nurse'),
 ('hospital','Paramedic','Paramedics','paramedic'),('hospital','Lab Technician','Paramedics','paramedic'),
 ('hospital','Pharmacist','Paramedics','paramedic'),('hospital','Clerk','Administrative staff','administration'),
 ('hospital','Driver','Support staff','support'),('hospital','Support Worker','Support staff','support');
create table nwdcms_private.organization_categories(
 id uuid primary key default gen_random_uuid(),institution_id uuid not null,district_id uuid not null,
 name text not null check(length(btrim(name)) between 2 and 100),attendance_category text not null check(attendance_category in ('teacher','school_support','doctor','nurse','paramedic','administration','support','health_staff')),
 active boolean not null default true,created_by uuid references auth.users(id),created_at timestamptz not null default now(),
 unique(id,institution_id,district_id),foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id)
);
create unique index organization_category_name on nwdcms_private.organization_categories(institution_id,lower(btrim(name)));
create table nwdcms_private.organization_designations(
 id uuid primary key default gen_random_uuid(),institution_id uuid not null,district_id uuid not null,category_id uuid not null,
 name text not null check(length(btrim(name)) between 2 and 120),active boolean not null default true,
 created_by uuid references auth.users(id),created_at timestamptz not null default now(),
 unique(id,institution_id,district_id),foreign key(category_id,institution_id,district_id) references nwdcms_private.organization_categories(id,institution_id,district_id)
);
create unique index organization_designation_name on nwdcms_private.organization_designations(institution_id,lower(btrim(name)));
create function nwdcms_private.seed_designations(p_institution uuid,p_defaults uuid[] default null) returns void language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;r record;cat uuid;begin
 select * into t from nwdcms_private.tenants where id=p_institution;
 for r in select * from nwdcms_private.designation_defaults where kind=t.kind and (p_defaults is null or id=any(p_defaults)) loop
  insert into nwdcms_private.organization_categories(institution_id,district_id,name,attendance_category) values(t.id,t.district_id,r.category_name,r.attendance_category) on conflict do nothing;
  select id into cat from nwdcms_private.organization_categories where institution_id=t.id and lower(name)=lower(r.category_name);
  insert into nwdcms_private.organization_designations(institution_id,district_id,category_id,name) values(t.id,t.district_id,cat,r.name) on conflict do nothing;
 end loop;
end $$;
do $$declare t record;p record;cat uuid;begin
 for t in select id from nwdcms_private.tenants where kind in ('school','hospital') loop perform nwdcms_private.seed_designations(t.id);end loop;
 for p in select distinct institution_id,district_id,category,btrim(designation) as designation from nwdcms_private.att_people where person_type='staff' and nullif(btrim(designation),'') is not null loop
  insert into nwdcms_private.organization_categories(institution_id,district_id,name,attendance_category) values(p.institution_id,p.district_id,initcap(replace(p.category,'_',' ')),p.category) on conflict do nothing;
  select id into cat from nwdcms_private.organization_categories where institution_id=p.institution_id and lower(name)=lower(initcap(replace(p.category,'_',' ')));
  insert into nwdcms_private.organization_designations(institution_id,district_id,category_id,name) values(p.institution_id,p.district_id,cat,p.designation) on conflict do nothing;
 end loop;
end $$;

create table nwdcms_private.employee_profiles(
 person_id uuid primary key,institution_id uuid not null,district_id uuid not null,
 father_name text not null check(length(btrim(father_name)) between 2 and 200),
 cnic text check(cnic ~ '^[0-9]{5}-[0-9]{7}-[0-9]$'),b_form text check(b_form ~ '^[0-9]{5}-[0-9]{7}-[0-9]$'),
 dob date not null check(dob>=date '1900-01-01'),gender text not null check(gender in ('Male','Female')),
 address text not null check(length(btrim(address)) between 5 and 1000),district text not null check(length(btrim(district)) between 2 and 100),
 tehsil text not null check(length(btrim(tehsil)) between 2 and 100),designation_id uuid not null,
 mobile text check(length(mobile) between 7 and 24),additional_contact text check(length(additional_contact)<=500),
 photo_reference text,version integer not null default 1,updated_at timestamptz not null default now(),updated_by uuid not null references auth.users(id),
 check(cnic is not null or b_form is not null),
 foreign key(person_id,institution_id,district_id) references nwdcms_private.att_people(id,institution_id,district_id),
 foreign key(designation_id,institution_id,district_id) references nwdcms_private.organization_designations(id,institution_id,district_id)
);
create unique index employee_cnic_unique on nwdcms_private.employee_profiles(district_id,cnic) where cnic is not null;
create unique index employee_b_form_unique on nwdcms_private.employee_profiles(district_id,b_form) where b_form is not null;
do $$declare t text;begin
 foreach t in array array['designation_defaults','organization_categories','organization_designations','employee_profiles'] loop
  execute format('alter table nwdcms_private.%I enable row level security',t);
  execute format('revoke all on nwdcms_private.%I from public,anon,authenticated,service_role',t);
  execute format('grant select on nwdcms_private.%I to authenticated',t);
 end loop;
end $$;
create policy designation_default_read on nwdcms_private.designation_defaults for select to authenticated using(public.nwdcms_access_context() is not null);
create policy organization_category_read on nwdcms_private.organization_categories for select to authenticated using(nwdcms_private.can_access(institution_id,'personnel.read'));
create policy organization_designation_read on nwdcms_private.organization_designations for select to authenticated using(nwdcms_private.can_access(institution_id,'personnel.read'));
create policy employee_profile_read on nwdcms_private.employee_profiles for select to authenticated using(nwdcms_private.can_access(institution_id,'personnel.read'));

create function public.nwdcms_org_defaults(p_kind text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_kind not in ('school','hospital') then raise exception 'Invalid organization' using errcode='22023';end if;
 return jsonb_build_object('rows',(select coalesce(jsonb_agg(to_jsonb(d) order by category_name,name),'[]') from nwdcms_private.designation_defaults d where kind=p_kind));
end $$;
create function public.nwdcms_org_configuration(p_institution_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t nwdcms_private.tenants;begin
 select * into t from nwdcms_private.tenants where id=p_institution_id and kind in ('school','hospital');
 if not found or not nwdcms_private.can_access(t.id,'personnel.read') then raise exception 'Forbidden' using errcode='42501';end if;
 return jsonb_build_object('institution_id',t.id,'district_id',t.district_id,'institution_name',t.name,'kind',t.kind,'can_manage',nwdcms_private.can_access(t.id,'designations.manage'),
 'categories',(select coalesce(jsonb_agg(to_jsonb(c) - 'created_by' - 'created_at' order by name),'[]') from nwdcms_private.organization_categories c where institution_id=t.id),
 'designations',(select coalesce(jsonb_agg((to_jsonb(d) - 'created_by' - 'created_at')||jsonb_build_object('category_name',c.name,'category_active',c.active,'attendance_category',c.attendance_category,'in_use',(select count(*) from nwdcms_private.employee_profiles e where e.designation_id=d.id)) order by d.name),'[]') from nwdcms_private.organization_designations d join nwdcms_private.organization_categories c on c.id=d.category_id where d.institution_id=t.id));
end $$;
create function public.nwdcms_org_configure(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;v_prior jsonb;v_id uuid;v_action text:=p_input->>'action';v_category nwdcms_private.organization_categories;v_designation nwdcms_private.organization_designations;
begin
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind in ('school','hospital') for update;
 if not found or not nwdcms_private.can_access(t.id,'designations.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('organization.configuration',p_input);if v_prior is not null then return v_prior;end if;
 if v_action='category.add' then
  insert into nwdcms_private.organization_categories(institution_id,district_id,name,attendance_category,created_by) values(t.id,t.district_id,btrim(p_input->>'name'),case when t.kind='school' then 'school_support' else 'health_staff' end,auth.uid()) returning id into v_id;
 elsif v_action='category.status' then
  select * into v_category from nwdcms_private.organization_categories where id=(p_input->>'id')::uuid and institution_id=t.id for update;
  if not found then raise exception 'Forbidden' using errcode='42501';end if;
  update nwdcms_private.organization_categories set active=(p_input->>'active')::boolean where id=v_category.id;v_id:=v_category.id;
 elsif v_action='designation.add' then
  select * into v_category from nwdcms_private.organization_categories where id=(p_input->>'category_id')::uuid and institution_id=t.id and active;
  if not found then raise exception 'Choose an active category' using errcode='22023';end if;
  insert into nwdcms_private.organization_designations(institution_id,district_id,category_id,name,created_by) values(t.id,t.district_id,v_category.id,btrim(p_input->>'name'),auth.uid()) returning id into v_id;
 elsif v_action='designation.status' then
  select * into v_designation from nwdcms_private.organization_designations where id=(p_input->>'id')::uuid and institution_id=t.id for update;
  if not found then raise exception 'Forbidden' using errcode='42501';end if;
  update nwdcms_private.organization_designations set active=(p_input->>'active')::boolean where id=v_designation.id;v_id:=v_designation.id;
 else raise exception 'Invalid configuration action' using errcode='22023';end if;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),v_action,t.id,p_input->>'reason',jsonb_build_object('configuration_id',v_id));
 return nwdcms_private.finish_operation(p_input,public.nwdcms_org_configuration(t.id));
end $$;

create function public.nwdcms_org_create(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_prior jsonb;t nwdcms_private.tenants;v_id uuid:=gen_random_uuid();v_defaults uuid[];v_district uuid:=(p_input->>'district_id')::uuid;v_kind text:=p_input->>'kind';
begin
 perform nwdcms_private.require_district(v_district,'institutions.manage');
 if v_kind not in ('school','hospital') or p_input->>'section' not in ('Male','Female') or length(btrim(p_input->>'name')) not between 2 and 240 or jsonb_typeof(p_input->'designation_ids') is distinct from 'array' then raise exception 'Invalid organization information' using errcode='22023';end if;
 select array_agg(distinct (value#>>'{}')::uuid) into v_defaults from jsonb_array_elements(p_input->'designation_ids');
 if coalesce(cardinality(v_defaults),0)=0 or cardinality(v_defaults)<>(select count(*) from nwdcms_private.designation_defaults where kind=v_kind and id=any(v_defaults)) then raise exception 'Choose applicable designations' using errcode='22023';end if;
 if not exists(select 1 from nwdcms_private.tenants where tehsil=p_input->>'tehsil' and sub_division=p_input->>'sub_division') then raise exception 'Choose the organization area' using errcode='22023';end if;
 if nullif(btrim(p_input->>'code'),'') is not null and exists(select 1 from nwdcms_private.tenants where district_id=v_district and kind=v_kind and code=btrim(p_input->>'code')) then raise exception 'Organization code already exists' using errcode='23505';end if;
 v_prior:=nwdcms_private.prior_operation('organization.create',p_input);if v_prior is not null then return v_prior;end if;
 insert into nwdcms_private.tenants(id,district_id,kind,name,code,section,sub_division,tehsil,location,login_name,operational)
 values(v_id,v_district,v_kind,btrim(p_input->>'name'),nullif(btrim(p_input->>'code'),''),p_input->>'section',p_input->>'sub_division',p_input->>'tehsil',nullif(btrim(p_input->>'location'),''),p_input->>'username',null);
 perform nwdcms_private.seed_designations(v_id,v_defaults);
 if nullif(p_input->>'office_id','') is not null then
  perform public.nwdcms_assign_institution(jsonb_build_object('institution_id',v_id,'office_id',p_input->>'office_id','management','manage','reason',p_input->>'reason','request_id',gen_random_uuid()));
 end if;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'organization.created',v_id,p_input->>'reason',jsonb_build_object('kind',v_kind,'designation_count',cardinality(v_defaults)));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.tenant_json(v_id));
end $$;

create function nwdcms_private.employee_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'institution_id',p.institution_id,'district_id',p.district_id,'institution_name',t.name,'kind',t.kind,'name',p.name,'origin',p.origin,'inactive_from',p.inactive_from,
 'father_name',e.father_name,'cnic',e.cnic,'b_form',e.b_form,'dob',e.dob,'gender',e.gender,'address',e.address,'district',e.district,'tehsil',e.tehsil,
 'designation_id',e.designation_id,'designation',coalesce(d.name,p.designation),'category',coalesce(c.name,initcap(replace(p.category,'_',' '))),
 'mobile',e.mobile,'additional_contact',e.additional_contact,'photo_reference',e.photo_reference,'version',coalesce(e.version,0),'complete',e.person_id is not null)
 from nwdcms_private.att_people p join nwdcms_private.tenants t on t.id=p.institution_id left join nwdcms_private.employee_profiles e on e.person_id=p.id
 left join nwdcms_private.organization_designations d on d.id=e.designation_id left join nwdcms_private.organization_categories c on c.id=d.category_id where p.id=p_id and p.person_type='staff'
$$;
create function public.nwdcms_employee_list(p_institution_id uuid default null,p_search text default '',p_page integer default 1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_total integer;begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_page not between 1 and 10000 or length(p_search)>100 then raise exception 'Invalid filters' using errcode='22023';end if;
 if p_institution_id is not null and not nwdcms_private.can_access(p_institution_id,'personnel.read') then raise exception 'Forbidden' using errcode='42501';end if;
 select count(*) into v_total from nwdcms_private.att_people p where p.person_type='staff' and (p_institution_id is null or p.institution_id=p_institution_id) and nwdcms_private.can_access(p.institution_id,'personnel.read') and (p_search='' or position(lower(p_search) in lower(p.name||' '||coalesce(p.designation,'')))>0);
 select coalesce(jsonb_agg(nwdcms_private.employee_json(id) order by name,id),'[]') into v_rows from(select p.id,p.name from nwdcms_private.att_people p where p.person_type='staff' and (p_institution_id is null or p.institution_id=p_institution_id) and nwdcms_private.can_access(p.institution_id,'personnel.read') and (p_search='' or position(lower(p_search) in lower(p.name||' '||coalesce(p.designation,'')))>0) order by p.name,p.id limit 20 offset (p_page-1)*20)q;
 return jsonb_build_object('rows',v_rows,'total',v_total,'page',p_page,'page_size',20);
end $$;
create function public.nwdcms_employee_detail(p_person_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p nwdcms_private.att_people;begin
 select * into p from nwdcms_private.att_people where id=p_person_id and person_type='staff';
 if not found or not nwdcms_private.can_access(p.institution_id,'personnel.read') then raise exception 'Forbidden' using errcode='42501';end if;
 return nwdcms_private.employee_json(p.id);
end $$;
create function public.nwdcms_employee_save(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;p nwdcms_private.att_people;e nwdcms_private.employee_profiles;d nwdcms_private.organization_designations;c nwdcms_private.organization_categories;
 v_id uuid;v_prior jsonb;v_cnic text:=nullif(btrim(p_input->>'cnic'),'');v_b_form text:=nullif(btrim(p_input->>'b_form'),'');v_key text;v_date date:=(p_input->>'dob')::date;
begin
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind in ('school','hospital') for update;
 if not found or not nwdcms_private.can_access(t.id,'personnel.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('employee.save',p_input);if v_prior is not null then return v_prior;end if;
 if length(btrim(p_input->>'name')) not between 2 and 200 or length(btrim(p_input->>'father_name')) not between 2 and 200 or v_date is null or v_date<date '1900-01-01' or v_date>(now() at time zone 'Asia/Karachi')::date or p_input->>'gender' not in ('Male','Female') or length(btrim(p_input->>'address')) not between 5 and 1000 or length(btrim(p_input->>'district')) not between 2 and 100 or length(btrim(p_input->>'tehsil')) not between 2 and 100 then raise exception 'Complete the employee information' using errcode='22023';end if;
 if (v_cnic is null and v_b_form is null) or (v_cnic is not null and (v_cnic !~ '^[0-9]{5}-[0-9]{7}-[0-9]$' or replace(v_cnic,'-','') ~ '^([0-9])\1{12}$')) or (v_b_form is not null and (v_b_form !~ '^[0-9]{5}-[0-9]{7}-[0-9]$' or replace(v_b_form,'-','') ~ '^([0-9])\1{12}$')) then raise exception 'Enter a valid CNIC or B-Form' using errcode='22023';end if;
 v_id:=nullif(p_input->>'person_id','')::uuid;
 if v_id is not null then
  select * into p from nwdcms_private.att_people where id=v_id and institution_id=t.id and person_type='staff' for update;
  if not found then raise exception 'Forbidden' using errcode='42501';end if;
  select * into e from nwdcms_private.employee_profiles where person_id=v_id for update;
  if coalesce(e.version,0) is distinct from (p_input->>'expected_version')::integer then raise exception 'STALE_EMPLOYEE' using errcode='P1003';end if;
 elsif (p_input->>'expected_version')::integer is distinct from 0 then raise exception 'Invalid employee version' using errcode='22023';end if;
 select * into d from nwdcms_private.organization_designations where id=(p_input->>'designation_id')::uuid and institution_id=t.id;
 if not found then raise exception 'Choose a permitted designation' using errcode='22023';end if;
 select * into c from nwdcms_private.organization_categories where id=d.category_id;
 if (not d.active or not c.active) and e.designation_id is distinct from d.id then raise exception 'This designation is retired' using errcode='22023';end if;
 for v_key in select distinct x from unnest(array[v_cnic,v_b_form]) x where x is not null order by x loop
  perform pg_advisory_xact_lock(hashtextextended(t.district_id::text||v_key,0));
  if exists(select 1 from nwdcms_private.employee_profiles where district_id=t.district_id and person_id is distinct from v_id and (cnic=v_key or b_form=v_key)) then raise exception 'Identification already registered' using errcode='23505';end if;
 end loop;
 if v_id is null then
  insert into nwdcms_private.att_people(institution_id,district_id,person_type,name,category,designation,origin,active_from,created_by) values(t.id,t.district_id,'staff',btrim(p_input->>'name'),c.attendance_category,d.name,'registered',(now() at time zone 'Asia/Karachi')::date,auth.uid()) returning id into v_id;
 else update nwdcms_private.att_people set name=btrim(p_input->>'name'),designation=d.name,category=c.attendance_category where id=v_id;end if;
 insert into nwdcms_private.employee_profiles(person_id,institution_id,district_id,father_name,cnic,b_form,dob,gender,address,district,tehsil,designation_id,mobile,additional_contact,updated_by)
 values(v_id,t.id,t.district_id,btrim(p_input->>'father_name'),v_cnic,v_b_form,v_date,p_input->>'gender',btrim(p_input->>'address'),btrim(p_input->>'district'),btrim(p_input->>'tehsil'),d.id,nullif(btrim(p_input->>'mobile'),''),nullif(btrim(p_input->>'additional_contact'),''),auth.uid())
 on conflict(person_id) do update set father_name=excluded.father_name,cnic=excluded.cnic,b_form=excluded.b_form,dob=excluded.dob,gender=excluded.gender,address=excluded.address,district=excluded.district,tehsil=excluded.tehsil,designation_id=excluded.designation_id,mobile=excluded.mobile,additional_contact=excluded.additional_contact,version=employee_profiles.version+1,updated_at=now(),updated_by=auth.uid();
 update nwdcms_private.att_days set state='draft',review_state='received',updated_at=now() where institution_id=t.id and attendance_date=(now() at time zone 'Asia/Karachi')::date;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'employee.saved',v_id,p_input->>'reason',jsonb_build_object('institution_id',t.id,'version',coalesce(e.version,0)+1));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.employee_json(v_id));
end $$;

insert into nwdcms_private.schema_versions(version) values(10);
notify pgrst,'reload schema';
