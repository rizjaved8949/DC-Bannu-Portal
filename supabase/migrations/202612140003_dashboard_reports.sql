-- Scoped operational dashboards, source HR register and real daily submissions.
create or replace function nwdcms_private.validate_hierarchy() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='office' and new.section not in ('Male','Female') then raise exception 'Choose Male or Female' using errcode='23514'; end if;
 if new.kind<>'district' and not exists(select 1 from nwdcms_private.tenants where id=new.district_id and kind='district') then raise exception 'Invalid district hierarchy' using errcode='23514'; end if;
 return new;
end $$;
create table nwdcms_private.staff_register(
 id uuid primary key default gen_random_uuid(),district_id uuid not null references nwdcms_private.tenants(id),
 source_serial integer not null check(source_serial>0),institution_id uuid,
 name text not null,designation text,contact text,sub_division text,tehsil text,source_record jsonb not null,
 unique(district_id,source_serial),foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id)
);
create index staff_institution on nwdcms_private.staff_register(institution_id);
create table nwdcms_private.daily_reports(
 id uuid primary key default gen_random_uuid(),institution_id uuid not null,district_id uuid not null,
 report_date date not null default ((now() at time zone 'Asia/Karachi')::date),
 submitted_by uuid not null references auth.users(id),request_id uuid not null,input jsonb not null,
 staff_present integer not null check(staff_present>=0),staff_total integer not null check(staff_total>=staff_present and staff_total<=1000000),
 students_present integer,students_total integer,patients_seen integer,notes text not null default '' check(length(notes)<=1000),
 status text not null default 'received' check(status in ('received','verified','rejected')),
 submitted_at timestamptz not null default now(),reviewed_at timestamptz,
 unique(submitted_by,request_id),foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id),
 check(students_present is null or (students_present>=0 and students_total>=students_present and students_total<=1000000)),
 check((students_present is null)=(students_total is null)),check(patients_seen is null or patients_seen between 0 and 1000000)
);
create index report_institution_date on nwdcms_private.daily_reports(institution_id,report_date,submitted_at desc);
create index report_latest on nwdcms_private.daily_reports(submitted_at desc,id);
alter table nwdcms_private.staff_register enable row level security;
alter table nwdcms_private.daily_reports enable row level security;
revoke all on nwdcms_private.staff_register,nwdcms_private.daily_reports from public,anon,authenticated;
grant select on nwdcms_private.staff_register,nwdcms_private.daily_reports to authenticated;
create policy staff_scope on nwdcms_private.staff_register for select to authenticated using(
 (institution_id is not null and nwdcms_private.can_access(institution_id,'personnel.read')) or
 (institution_id is null and nwdcms_private.can_access(district_id,'personnel.read')));
create policy report_scope on nwdcms_private.daily_reports for select to authenticated using(nwdcms_private.can_access(institution_id,'attendance.read'));

create function nwdcms_private.readable_tenant(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',t.id,'district_id',t.district_id,'name',t.name,'kind',t.kind,'code',t.code,
 'section',case when t.section in ('Male','Female') then t.section else null end,
 'sub_division',t.sub_division,'tehsil',t.tehsil,'location',t.location,'operational',t.operational,
 'office_name',o.name,'account_active',a.active,
 'source_record',t.source_payload->'source_record')
 from nwdcms_private.tenants t left join nwdcms_private.accounts a on a.tenant_id=t.id
 left join nwdcms_private.assignments x on x.institution_id=t.id and x.active
 left join nwdcms_private.tenants o on o.id=x.office_id where t.id=p_id;
$$;
create function public.nwdcms_workspace_summary() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;v_today date:=(now() at time zone 'Asia/Karachi')::date;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 with scope as(select * from nwdcms_private.tenants t where t.kind in ('school','hospital') and nwdcms_private.can_access(t.id,'institutions.read')),
 latest as(select distinct on(r.institution_id) r.* from nwdcms_private.daily_reports r join scope s on s.id=r.institution_id where r.report_date=v_today and nwdcms_private.can_access(r.institution_id,'attendance.read') order by r.institution_id,r.submitted_at desc,r.id desc)
 select jsonb_build_object('reporting_date',v_today,'schools',(select count(*) from scope where kind='school'),'hospitals',(select count(*) from scope where kind='hospital'),
 'operational',(select count(*) from scope where operational),'male',(select count(*) from scope where section='Male'),'female',(select count(*) from scope where section='Female'),
 'students',(select coalesce(sum((source_payload->'source_record'->>'students')::integer),0) from scope where kind='school'),
 'student_records',(select count(*) from scope where kind='school' and source_payload->'source_record'->>'students' is not null),
 'teachers',(select coalesce(sum((source_payload->'source_record'->>'teachers')::integer),0) from scope where kind='school'),
 'named_staff',(select count(*) from nwdcms_private.staff_register s where (s.institution_id is not null and nwdcms_private.can_access(s.institution_id,'personnel.read')) or (s.institution_id is null and nwdcms_private.can_access(s.district_id,'personnel.read'))),
 'reports_today',(select count(*) from latest),'awaiting_report',(select count(*) from scope)-(select count(*) from latest),
 'pending_review',(select count(*) from latest where status='received'),'verified',(select count(*) from latest where status='verified'),
 'staff_present',(select coalesce(sum(staff_present),0) from latest),'staff_total',(select coalesce(sum(staff_total),0) from latest),
 'students_present',(select coalesce(sum(students_present),0) from latest),'patients_seen',(select coalesce(sum(patients_seen),0) from latest),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('name',q.name,'total',q.total,'reported',q.reported) order by q.name) from (select coalesce(s.sub_division,'Area not recorded') as name,count(*) as total,count(l.id) as reported from scope s left join latest l on l.institution_id=s.id group by s.sub_division) q),'[]')) into v_result;
 return v_result;
end $$;
create function public.nwdcms_read_institutions(p_kind text,p_search text default '',p_page integer default 1,p_section text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_count integer;v_rows jsonb;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_kind not in ('school','hospital','office') or p_page not between 1 and 10000 or length(p_search)>100 or (p_section is not null and p_section not in ('Male','Female')) then raise exception 'Invalid filters' using errcode='22023'; end if;
 select count(*) into v_count from nwdcms_private.tenants t where kind=p_kind and nwdcms_private.can_access(id,'institutions.read') and (p_section is null or section=p_section) and (p_search='' or position(lower(p_search) in lower(name||' '||coalesce(code,'')))>0);
 select coalesce(jsonb_agg(nwdcms_private.readable_tenant(id) order by name,id),'[]') into v_rows from (select id,name from nwdcms_private.tenants where kind=p_kind and nwdcms_private.can_access(id,'institutions.read') and (p_section is null or section=p_section) and (p_search='' or position(lower(p_search) in lower(name||' '||coalesce(code,'')))>0) order by name,id limit 20 offset (p_page-1)*20) q;
 return jsonb_build_object('rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;
create function public.nwdcms_read_institution(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not nwdcms_private.can_access(p_id,'institutions.read') then raise exception 'Forbidden' using errcode='42501'; end if;
 return nwdcms_private.readable_tenant(p_id);
end $$;
create function public.nwdcms_read_staff(p_search text default '',p_page integer default 1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_count integer;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_page not between 1 and 10000 or length(p_search)>100 then raise exception 'Invalid filters' using errcode='22023'; end if;
 select count(*) into v_count from nwdcms_private.staff_register s where ((s.institution_id is not null and nwdcms_private.can_access(s.institution_id,'personnel.read')) or (s.institution_id is null and nwdcms_private.can_access(s.district_id,'personnel.read'))) and (p_search='' or position(lower(p_search) in lower(s.name||' '||coalesce(s.designation,'')))>0);
 select coalesce(jsonb_agg(q.row order by q.name,q.id),'[]') into v_rows from (
 select s.id,s.name,jsonb_build_object('id',s.id,'district_id',s.district_id,'name',s.name,'designation',s.designation,'contact',s.contact,'institution_name',s.source_record->>'facilityName','institution_id',s.institution_id,'sub_division',s.sub_division,'tehsil',s.tehsil) as row from nwdcms_private.staff_register s
 where ((s.institution_id is not null and nwdcms_private.can_access(s.institution_id,'personnel.read')) or (s.institution_id is null and nwdcms_private.can_access(s.district_id,'personnel.read'))) and (p_search='' or position(lower(p_search) in lower(s.name||' '||coalesce(s.designation,'')))>0) order by s.name,s.id limit 20 offset (p_page-1)*20) q;
 return jsonb_build_object('rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;
create function public.nwdcms_import_staff(p_district_id uuid,p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;v_tenant uuid;v_old jsonb;v_inserted integer:=0;v_unchanged integer:=0;
begin
 perform nwdcms_private.require_district(p_district_id,'personnel.manage');
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 then raise exception 'Invalid source batch' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_district_id::text||'staff-register',0));
 for r in select value from jsonb_array_elements(p_rows) loop
 if jsonb_typeof(r) is distinct from 'object' or length(r->>'name') not between 1 and 200 or (r->>'serial')::integer is null then raise exception 'Invalid staff row' using errcode='22023'; end if;
 select source_record into v_old from nwdcms_private.staff_register where district_id=p_district_id and source_serial=(r->>'serial')::integer;
 if found then
 if v_old is distinct from r then raise exception 'Source conflict; preserve and reconcile' using errcode='23505'; end if;
 v_unchanged:=v_unchanged+1;continue;
 end if;
 v_tenant:=null;
 if r->>'facilitySerial' is not null then
 select id into v_tenant from nwdcms_private.tenants where district_id=p_district_id and kind='hospital' and source_key='health:'||(r->>'facilitySerial');
 if not found then raise exception 'Missing source institution' using errcode='23514'; end if;
 end if;
 insert into nwdcms_private.staff_register(district_id,source_serial,institution_id,name,designation,contact,sub_division,tehsil,source_record)
 values(p_district_id,(r->>'serial')::integer,v_tenant,r->>'name',r->>'designation',r->>'contact',r->>'subDivision',r->>'tehsil',r);
 v_inserted:=v_inserted+1;
 end loop;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'staff.source_imported',p_district_id,'Original government HR register import',jsonb_build_object('inserted',v_inserted,'unchanged',v_unchanged));
 return jsonb_build_object('inserted',v_inserted,'unchanged',v_unchanged);
end $$;
create function nwdcms_private.report_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'district_id',r.district_id,'institution_id',r.institution_id,'institution_name',t.name,'kind',t.kind,'section',case when t.section in ('Male','Female') then t.section else null end,'report_date',r.report_date,'submitted_at',r.submitted_at,'staff_present',r.staff_present,'staff_total',r.staff_total,'students_present',r.students_present,'students_total',r.students_total,'patients_seen',r.patients_seen,'notes',r.notes,'status',r.status,'can_review',nwdcms_private.can_access(t.id,'attendance.approve')) from nwdcms_private.daily_reports r join nwdcms_private.tenants t on t.id=r.institution_id where r.id=p_id;
$$;
create function public.nwdcms_read_reports(p_page integer default 1,p_search text default '',p_status text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_count integer;v_rows jsonb;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_page not between 1 and 10000 or length(p_search)>100 or (p_status is not null and p_status not in ('received','verified','rejected')) then raise exception 'Invalid filters' using errcode='22023'; end if;
 select count(*) into v_count from nwdcms_private.daily_reports r join nwdcms_private.tenants t on t.id=r.institution_id where nwdcms_private.can_access(t.id,'attendance.read') and (p_status is null or r.status=p_status) and (p_search='' or position(lower(p_search) in lower(t.name||' '||coalesce(t.code,'')))>0);
 select coalesce(jsonb_agg(nwdcms_private.report_json(id) order by submitted_at desc,id),'[]') into v_rows from (select r.id,r.submitted_at from nwdcms_private.daily_reports r join nwdcms_private.tenants t on t.id=r.institution_id where nwdcms_private.can_access(t.id,'attendance.read') and (p_status is null or r.status=p_status) and (p_search='' or position(lower(p_search) in lower(t.name||' '||coalesce(t.code,'')))>0) order by r.submitted_at desc,r.id limit 20 offset (p_page-1)*20) q;
 return jsonb_build_object('rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;
create function public.nwdcms_submit_report(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;r nwdcms_private.daily_reports;v_id uuid;
begin
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind in ('school','hospital') for update;
 if not found or not nwdcms_private.can_access(t.id,'attendance.record') then raise exception 'Forbidden' using errcode='42501'; end if;
 select * into r from nwdcms_private.daily_reports where submitted_by=auth.uid() and request_id=(p_input->>'request_id')::uuid;
 if found then
 if r.input is distinct from p_input then raise exception 'Request conflict' using errcode='23505'; end if;
 return nwdcms_private.report_json(r.id);
 end if;
 if t.kind='school' and (p_input->>'students_present' is null or p_input->>'students_total' is null or p_input->>'patients_seen' is not null) then raise exception 'Enter school attendance totals' using errcode='22023'; end if;
 if t.kind='hospital' and (p_input->>'patients_seen' is null or p_input->>'students_present' is not null or p_input->>'students_total' is not null) then raise exception 'Enter health facility totals' using errcode='22023'; end if;
 insert into nwdcms_private.daily_reports(institution_id,district_id,submitted_by,request_id,input,staff_present,staff_total,students_present,students_total,patients_seen,notes)
 values(t.id,t.district_id,auth.uid(),(p_input->>'request_id')::uuid,p_input,(p_input->>'staff_present')::integer,(p_input->>'staff_total')::integer,(p_input->>'students_present')::integer,(p_input->>'students_total')::integer,(p_input->>'patients_seen')::integer,coalesce(p_input->>'notes','')) returning id into v_id;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'report.submitted',t.id,'Institution submitted daily attendance totals',jsonb_build_object('report_id',v_id));
 return nwdcms_private.report_json(v_id);
end $$;
create function public.nwdcms_review_report(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r nwdcms_private.daily_reports;v_prior jsonb;
begin
 select * into r from nwdcms_private.daily_reports where id=(p_input->>'report_id')::uuid for update;
 if not found or not nwdcms_private.can_access(r.institution_id,'attendance.approve') then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_input->>'status' not in ('verified','rejected') then raise exception 'Invalid review status' using errcode='22023'; end if;
 v_prior:=nwdcms_private.prior_operation('report.review',p_input);if v_prior is not null then return v_prior;end if;
 update nwdcms_private.daily_reports set status=p_input->>'status',reviewed_at=now() where id=r.id;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,old_value,new_value) values(auth.uid(),'report.reviewed',r.id,p_input->>'reason',jsonb_build_object('status',r.status),jsonb_build_object('status',p_input->>'status'));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.report_json(r.id));
end $$;
revoke all on function nwdcms_private.readable_tenant(uuid),nwdcms_private.report_json(uuid) from public,anon,authenticated,service_role;
revoke all on function public.nwdcms_workspace_summary(),public.nwdcms_read_institutions(text,text,integer,text),public.nwdcms_read_institution(uuid),public.nwdcms_read_staff(text,integer),public.nwdcms_import_staff(uuid,jsonb),public.nwdcms_read_reports(integer,text,text),public.nwdcms_submit_report(jsonb),public.nwdcms_review_report(jsonb) from public,anon,service_role;
grant execute on function public.nwdcms_workspace_summary(),public.nwdcms_read_institutions(text,text,integer,text),public.nwdcms_read_institution(uuid),public.nwdcms_read_staff(text,integer),public.nwdcms_import_staff(uuid,jsonb),public.nwdcms_read_reports(integer,text,text),public.nwdcms_submit_report(jsonb),public.nwdcms_review_report(jsonb) to authenticated;
insert into nwdcms_private.schema_versions(version) values(3);
notify pgrst,'reload schema';
