-- Direct database implementation authorized by the project owner on 14 Dec 2026.
-- Schema version 12. Service and professional details for institution staff.
--
-- Version 10 recorded who an employee is (identity, address, designation) but not
-- how they serve: terms of employment, pay scale, dates of appointment and posting,
-- qualification and, for clinical staff, their council registration. A hospital
-- cannot staff a shift, or an office verify a doctor, without these.
--
-- Additive only. Every new column is nullable, so the records saved under version 10
-- stay valid and simply show as missing service details until the institution
-- completes them. The next save of any record must include them.
--
-- Designations are unchanged: an institution still chooses only from the list its
-- office keeps (organization_designations), and can never add one itself.

alter table nwdcms_private.employee_profiles
 add column employment_type text check(employment_type in ('Regular','Contract','Adhoc','Daily wages','Programme')),
 add column bps smallint check(bps between 1 and 22),
 add column personnel_number text check(personnel_number ~ '^[A-Za-z0-9/-]{2,40}$'),
 add column appointment_date date check(appointment_date>=date '1950-01-01'),
 add column posting_date date check(posting_date>=date '1950-01-01'),
 add column qualification text check(length(btrim(qualification)) between 2 and 200),
 add column specialization text check(length(btrim(specialization)) between 2 and 200),
 add column council text check(council in ('PMDC','PNMC','Pharmacy Council of Pakistan','Other')),
 add column council_number text check(length(btrim(council_number)) between 2 and 60),
 add column council_valid_until date,
 add column duty_shift text check(duty_shift in ('Morning','Evening','Night','Rotating')),
 add constraint posting_after_appointment check(posting_date is null or appointment_date is null or posting_date>=appointment_date),
 add constraint council_number_with_body check((council is null)=(council_number is null));
create unique index employee_personnel_number_unique on nwdcms_private.employee_profiles(district_id,upper(personnel_number)) where personnel_number is not null;

-- Clinical designations need a council registration; the attendance category of the
-- designation's group says which council.
create function nwdcms_private.required_council(p_category text) returns text language sql immutable set search_path='' as $$
 select case p_category when 'doctor' then 'PMDC' when 'nurse' then 'PNMC' else null end
$$;

create or replace function nwdcms_private.employee_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'institution_id',p.institution_id,'district_id',p.district_id,'institution_name',t.name,'kind',t.kind,'name',p.name,'origin',p.origin,'inactive_from',p.inactive_from,
 'father_name',e.father_name,'cnic',e.cnic,'b_form',e.b_form,'dob',e.dob,'gender',e.gender,'address',e.address,'district',e.district,'tehsil',e.tehsil,
 'designation_id',e.designation_id,'designation',coalesce(d.name,p.designation),'category',coalesce(c.name,initcap(replace(p.category,'_',' '))),'attendance_category',p.category,
 'mobile',e.mobile,'additional_contact',e.additional_contact,'photo_reference',e.photo_reference,'version',coalesce(e.version,0),'complete',e.person_id is not null,
 'employment_type',e.employment_type,'bps',e.bps,'personnel_number',e.personnel_number,'appointment_date',e.appointment_date,'posting_date',e.posting_date,
 'qualification',e.qualification,'specialization',e.specialization,'council',e.council,'council_number',e.council_number,'council_valid_until',e.council_valid_until,'duty_shift',e.duty_shift,
 'service_complete',e.person_id is not null and e.employment_type is not null and e.appointment_date is not null and e.posting_date is not null and e.qualification is not null
  and (t.kind<>'hospital' or e.duty_shift is not null) and (nwdcms_private.required_council(p.category) is null or e.council_number is not null),
 'updated_at',e.updated_at)
 from nwdcms_private.att_people p join nwdcms_private.tenants t on t.id=p.institution_id left join nwdcms_private.employee_profiles e on e.person_id=p.id
 left join nwdcms_private.organization_designations d on d.id=e.designation_id left join nwdcms_private.organization_categories c on c.id=d.category_id where p.id=p_id and p.person_type='staff'
$$;

-- The list gains a staff-group filter and a summary for the institution's header.
drop function public.nwdcms_employee_list(uuid,text,integer);
create function public.nwdcms_employee_list(p_institution_id uuid default null,p_search text default '',p_page integer default 1,p_category text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_total integer;v_summary jsonb;begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_page not between 1 and 10000 or length(p_search)>100 or p_category not in ('','teacher','school_support','doctor','nurse','paramedic','administration','support','health_staff') then raise exception 'Invalid filters' using errcode='22023';end if;
 if p_institution_id is not null and not nwdcms_private.can_access(p_institution_id,'personnel.read') then raise exception 'Forbidden' using errcode='42501';end if;
 with scope as(
  select p.id,p.name,p.category,e.person_id is not null as complete,
   e.person_id is not null and e.employment_type is not null and e.appointment_date is not null and e.posting_date is not null and e.qualification is not null
   and (t.kind<>'hospital' or e.duty_shift is not null) and (nwdcms_private.required_council(p.category) is null or e.council_number is not null) as service
  from nwdcms_private.att_people p join nwdcms_private.tenants t on t.id=p.institution_id left join nwdcms_private.employee_profiles e on e.person_id=p.id
  where p.person_type='staff' and (p_institution_id is null or p.institution_id=p_institution_id) and nwdcms_private.can_access(p.institution_id,'personnel.read')
  and (p_search='' or position(lower(p_search) in lower(p.name||' '||coalesce(p.designation,'')||' '||coalesce(e.cnic,'')||' '||coalesce(e.personnel_number,'')))>0)),
 picked as(select id,name from scope where p_category='' or category=p_category)
 select jsonb_build_object('total',(select count(*) from scope),'complete',(select count(*) from scope where service),'partial',(select count(*) from scope where complete and not service),'name_only',(select count(*) from scope where not complete),
   'groups',coalesce((select jsonb_object_agg(category,n) from(select category,count(*) n from scope group by category)g),'{}'::jsonb)),
  (select count(*) from picked),
  (select coalesce(jsonb_agg(nwdcms_private.employee_json(id) order by name,id),'[]') from(select id,name from picked order by name,id limit 20 offset (p_page-1)*20)q)
 into v_summary,v_total,v_rows;
 return jsonb_build_object('rows',v_rows,'total',v_total,'page',p_page,'page_size',20,'summary',v_summary);
end $$;
revoke all on function public.nwdcms_employee_list(uuid,text,integer,text) from public,anon,service_role;
grant execute on function public.nwdcms_employee_list(uuid,text,integer,text) to authenticated;

create or replace function public.nwdcms_employee_save(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;p nwdcms_private.att_people;e nwdcms_private.employee_profiles;d nwdcms_private.organization_designations;c nwdcms_private.organization_categories;
 v_id uuid;v_prior jsonb;v_cnic text:=nullif(btrim(p_input->>'cnic'),'');v_b_form text:=nullif(btrim(p_input->>'b_form'),'');v_key text;v_date date:=(p_input->>'dob')::date;
 v_today date:=(now() at time zone 'Asia/Karachi')::date;v_type text:=p_input->>'employment_type';v_bps smallint:=nullif(p_input->>'bps','')::smallint;
 v_personnel text:=nullif(upper(btrim(p_input->>'personnel_number')),'');v_appointed date:=nullif(p_input->>'appointment_date','')::date;v_posted date:=nullif(p_input->>'posting_date','')::date;
 v_qualification text:=nullif(btrim(p_input->>'qualification'),'');v_specialization text:=nullif(btrim(p_input->>'specialization'),'');
 v_council text:=nullif(p_input->>'council','');v_council_number text:=nullif(btrim(p_input->>'council_number'),'');v_council_until date:=nullif(p_input->>'council_valid_until','')::date;
 v_shift text:=nullif(p_input->>'duty_shift','');v_required text;
begin
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind in ('school','hospital') for update;
 if not found or not nwdcms_private.can_access(t.id,'personnel.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('employee.save',p_input);if v_prior is not null then return v_prior;end if;
 if length(btrim(p_input->>'name')) not between 2 and 200 or length(btrim(p_input->>'father_name')) not between 2 and 200 or v_date is null or v_date<date '1900-01-01' or v_date>v_today or p_input->>'gender' not in ('Male','Female') or length(btrim(p_input->>'address')) not between 5 and 1000 or length(btrim(p_input->>'district')) not between 2 and 100 or length(btrim(p_input->>'tehsil')) not between 2 and 100 then raise exception 'Complete the employee information' using errcode='22023';end if;
 if (v_cnic is null and v_b_form is null) or (v_cnic is not null and (v_cnic !~ '^[0-9]{5}-[0-9]{7}-[0-9]$' or replace(v_cnic,'-','') ~ '^([0-9])\1{12}$')) or (v_b_form is not null and (v_b_form !~ '^[0-9]{5}-[0-9]{7}-[0-9]$' or replace(v_b_form,'-','') ~ '^([0-9])\1{12}$')) then raise exception 'Enter a valid CNIC or B-Form' using errcode='22023';end if;
 v_id:=nullif(p_input->>'person_id','')::uuid;
 if v_id is not null then
  select * into p from nwdcms_private.att_people where id=v_id and institution_id=t.id and person_type='staff' for update;
  if not found then raise exception 'Forbidden' using errcode='42501';end if;
  select * into e from nwdcms_private.employee_profiles where person_id=v_id for update;
  if coalesce(e.version,0) is distinct from (p_input->>'expected_version')::integer then raise exception 'STALE_EMPLOYEE' using errcode='P1003';end if;
 elsif (p_input->>'expected_version')::integer is distinct from 0 then raise exception 'Invalid employee version' using errcode='22023';end if;
 -- The designation must be one the office allows for this institution.
 select * into d from nwdcms_private.organization_designations where id=(p_input->>'designation_id')::uuid and institution_id=t.id;
 if not found then raise exception 'Choose a permitted designation' using errcode='22023';end if;
 select * into c from nwdcms_private.organization_categories where id=d.category_id;
 if (not d.active or not c.active) and e.designation_id is distinct from d.id then raise exception 'This designation is retired' using errcode='22023';end if;
 -- Service details.
 v_required:=case when t.kind='hospital' then nwdcms_private.required_council(c.attendance_category) end;
 if v_type is null or v_type not in ('Regular','Contract','Adhoc','Daily wages','Programme')
  or (v_type='Regular' and v_bps is null) or (v_bps is not null and v_bps not between 1 and 22)
  or (v_personnel is not null and v_personnel !~ '^[A-Z0-9/-]{2,40}$')
  or v_appointed is null or v_appointed>v_today or v_appointed<v_date+interval '15 years'
  or v_posted is null or v_posted>v_today or v_posted<v_appointed
  or v_qualification is null or length(v_qualification)>200 or length(v_specialization)>200
  or (t.kind='hospital' and (v_shift is null or v_shift not in ('Morning','Evening','Night','Rotating'))) or (t.kind='school' and (v_shift is not null or v_council is not null))
  or (v_council is null)<>(v_council_number is null) or (v_council is not null and v_council not in ('PMDC','PNMC','Pharmacy Council of Pakistan','Other'))
  or (v_required is not null and v_council is distinct from v_required) or length(v_council_number)>60
  or (v_council_until is not null and (v_council is null or v_council_until<date '2000-01-01')) then raise exception 'Complete the service details' using errcode='22023';end if;
 for v_key in select distinct x from unnest(array[v_cnic,v_b_form]) x where x is not null order by x loop
  perform pg_advisory_xact_lock(hashtextextended(t.district_id::text||v_key,0));
  if exists(select 1 from nwdcms_private.employee_profiles where district_id=t.district_id and person_id is distinct from v_id and (cnic=v_key or b_form=v_key)) then raise exception 'Identification already registered' using errcode='23505';end if;
 end loop;
 if v_personnel is not null then
  perform pg_advisory_xact_lock(hashtextextended(t.district_id::text||'personnel:'||v_personnel,0));
  if exists(select 1 from nwdcms_private.employee_profiles where district_id=t.district_id and person_id is distinct from v_id and upper(personnel_number)=v_personnel) then raise exception 'Personnel number already registered' using errcode='23505';end if;
 end if;
 if v_id is null then
  insert into nwdcms_private.att_people(institution_id,district_id,person_type,name,category,designation,origin,active_from,created_by) values(t.id,t.district_id,'staff',btrim(p_input->>'name'),c.attendance_category,d.name,'registered',v_today,auth.uid()) returning id into v_id;
 else update nwdcms_private.att_people set name=btrim(p_input->>'name'),designation=d.name,category=c.attendance_category where id=v_id;end if;
 insert into nwdcms_private.employee_profiles(person_id,institution_id,district_id,father_name,cnic,b_form,dob,gender,address,district,tehsil,designation_id,mobile,additional_contact,updated_by,
  employment_type,bps,personnel_number,appointment_date,posting_date,qualification,specialization,council,council_number,council_valid_until,duty_shift)
 values(v_id,t.id,t.district_id,btrim(p_input->>'father_name'),v_cnic,v_b_form,v_date,p_input->>'gender',btrim(p_input->>'address'),btrim(p_input->>'district'),btrim(p_input->>'tehsil'),d.id,nullif(btrim(p_input->>'mobile'),''),nullif(btrim(p_input->>'additional_contact'),''),auth.uid(),
  v_type,v_bps,v_personnel,v_appointed,v_posted,v_qualification,v_specialization,v_council,v_council_number,v_council_until,v_shift)
 on conflict(person_id) do update set father_name=excluded.father_name,cnic=excluded.cnic,b_form=excluded.b_form,dob=excluded.dob,gender=excluded.gender,address=excluded.address,district=excluded.district,tehsil=excluded.tehsil,designation_id=excluded.designation_id,mobile=excluded.mobile,additional_contact=excluded.additional_contact,
  employment_type=excluded.employment_type,bps=excluded.bps,personnel_number=excluded.personnel_number,appointment_date=excluded.appointment_date,posting_date=excluded.posting_date,qualification=excluded.qualification,specialization=excluded.specialization,
  council=excluded.council,council_number=excluded.council_number,council_valid_until=excluded.council_valid_until,duty_shift=excluded.duty_shift,
  version=employee_profiles.version+1,updated_at=now(),updated_by=auth.uid();
 update nwdcms_private.att_days set state='draft',review_state='received',updated_at=now() where institution_id=t.id and attendance_date=v_today;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'employee.saved',v_id,p_input->>'reason',jsonb_build_object('institution_id',t.id,'version',coalesce(e.version,0)+1));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.employee_json(v_id));
end $$;

revoke all on function nwdcms_private.required_council(text) from public,anon,authenticated,service_role;
insert into nwdcms_private.schema_versions(version) values(12);
notify pgrst,'reload schema';
