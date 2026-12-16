-- Direct database implementation authorized by the project owner on 14 Dec 2026.
-- Schema version 13. Classes and complete student records for schools.
--
-- Until now a student existed only as a name with a free-text class on the attendance
-- list. A school can now keep its classes (grade, section, class teacher, room,
-- capacity) and a complete record for every student: admission, identity, guardian and
-- address, class moves and leaving.
--
-- Additive only. Students stay in nwdcms_private.att_people, so daily attendance keeps
-- working unchanged: att_people.class_group always holds the student's class name and
-- is updated whenever the class is renamed or the student moves. Names already added
-- through "Names for attendance" remain and can be completed into full records.
--
-- Only the school itself (personnel.manage on its own tenant) changes classes and
-- students. Offices and the district read them through personnel.read.

create table nwdcms_private.school_classes(
 id uuid primary key default gen_random_uuid(),institution_id uuid not null,district_id uuid not null,
 grade text not null check(grade in ('ECE','Katchi','Class 1','Class 2','Class 3','Class 4','Class 5','Class 6','Class 7','Class 8','Class 9','Class 10','Class 11','Class 12')),
 section text check(section ~ '^[A-Za-z0-9 ]{1,20}$'),
 class_teacher_id uuid,capacity smallint check(capacity between 1 and 150),room text check(length(btrim(room)) between 1 and 40),
 active boolean not null default true,version integer not null default 1,
 created_by uuid references auth.users(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(id,institution_id,district_id),
 foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id),
 foreign key(class_teacher_id,institution_id,district_id) references nwdcms_private.att_people(id,institution_id,district_id)
);
create unique index school_class_name on nwdcms_private.school_classes(institution_id,grade,upper(coalesce(btrim(section),'')));

create table nwdcms_private.student_profiles(
 person_id uuid primary key,institution_id uuid not null,district_id uuid not null,class_id uuid not null,
 admission_number text not null check(admission_number ~ '^[A-Z0-9/-]{1,30}$'),admission_date date not null check(admission_date>=date '1990-01-01'),
 father_name text not null check(length(btrim(father_name)) between 2 and 200),
 b_form text check(b_form ~ '^[0-9]{5}-[0-9]{7}-[0-9]$'),dob date not null check(dob>=date '1990-01-01'),gender text not null check(gender in ('Male','Female')),
 guardian_name text not null check(length(btrim(guardian_name)) between 2 and 200),
 guardian_relation text not null check(guardian_relation in ('Father','Mother','Brother','Sister','Uncle','Grandfather','Grandmother','Other')),
 guardian_cnic text check(guardian_cnic ~ '^[0-9]{5}-[0-9]{7}-[0-9]$'),guardian_mobile text check(length(guardian_mobile) between 7 and 24),
 address text not null check(length(btrim(address)) between 5 and 1000),previous_school text check(length(btrim(previous_school)) between 2 and 200),
 leaving_date date,leaving_reason text check(leaving_reason in ('Transferred to another school','Left school','Completed school','Other')),
 version integer not null default 1,updated_at timestamptz not null default now(),updated_by uuid not null references auth.users(id),
 check((leaving_date is null)=(leaving_reason is null)),check(leaving_date is null or leaving_date>=admission_date),
 foreign key(person_id,institution_id,district_id) references nwdcms_private.att_people(id,institution_id,district_id),
 foreign key(class_id,institution_id,district_id) references nwdcms_private.school_classes(id,institution_id,district_id)
);
create unique index student_admission_number on nwdcms_private.student_profiles(institution_id,admission_number);
create unique index student_b_form_unique on nwdcms_private.student_profiles(district_id,b_form) where b_form is not null;
create index student_class on nwdcms_private.student_profiles(class_id);

do $$declare t text;begin
 foreach t in array array['school_classes','student_profiles'] loop
  execute format('alter table nwdcms_private.%I enable row level security',t);
  execute format('revoke all on nwdcms_private.%I from public,anon,authenticated,service_role',t);
  execute format('grant select on nwdcms_private.%I to authenticated',t);
 end loop;
end $$;
create policy school_class_read on nwdcms_private.school_classes for select to authenticated using(nwdcms_private.can_access(institution_id,'personnel.read'));
create policy student_profile_read on nwdcms_private.student_profiles for select to authenticated using(nwdcms_private.can_access(institution_id,'personnel.read'));

create function nwdcms_private.class_label(p_grade text,p_section text) returns text language sql immutable set search_path='' as $$
 select p_grade||coalesce(' '||nullif(upper(btrim(p_section)),''),'')
$$;
create function nwdcms_private.grade_order(p_grade text) returns integer language sql immutable set search_path='' as $$
 select array_position(array['ECE','Katchi','Class 1','Class 2','Class 3','Class 4','Class 5','Class 6','Class 7','Class 8','Class 9','Class 10','Class 11','Class 12'],p_grade)
$$;

create function nwdcms_private.class_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'institution_id',c.institution_id,'district_id',c.district_id,'grade',c.grade,'section',c.section,
  'name',nwdcms_private.class_label(c.grade,c.section),'class_teacher_id',c.class_teacher_id,'class_teacher',tp.name,'capacity',c.capacity,'room',c.room,'active',c.active,'version',c.version,
  'students',(select count(*) from nwdcms_private.student_profiles s join nwdcms_private.att_people p on p.id=s.person_id where s.class_id=c.id and s.leaving_date is null and p.inactive_from is null),
  'boys',(select count(*) from nwdcms_private.student_profiles s join nwdcms_private.att_people p on p.id=s.person_id where s.class_id=c.id and s.leaving_date is null and p.inactive_from is null and s.gender='Male'),
  'girls',(select count(*) from nwdcms_private.student_profiles s join nwdcms_private.att_people p on p.id=s.person_id where s.class_id=c.id and s.leaving_date is null and p.inactive_from is null and s.gender='Female'))
 from nwdcms_private.school_classes c left join nwdcms_private.att_people tp on tp.id=c.class_teacher_id where c.id=p_id
$$;

create function nwdcms_private.student_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'institution_id',p.institution_id,'district_id',p.district_id,'institution_name',t.name,'name',p.name,'origin',p.origin,
  'class_id',s.class_id,'class_name',coalesce(nwdcms_private.class_label(c.grade,c.section),p.class_group),'grade',c.grade,
  'admission_number',s.admission_number,'admission_date',s.admission_date,'father_name',s.father_name,'b_form',s.b_form,'dob',s.dob,'gender',s.gender,
  'guardian_name',s.guardian_name,'guardian_relation',s.guardian_relation,'guardian_cnic',s.guardian_cnic,'guardian_mobile',s.guardian_mobile,
  'address',s.address,'previous_school',s.previous_school,'leaving_date',s.leaving_date,'leaving_reason',s.leaving_reason,
  'status',case when s.leaving_date is not null or p.inactive_from is not null then 'left' else 'current' end,
  'complete',s.person_id is not null,'version',coalesce(s.version,0),'updated_at',s.updated_at)
 from nwdcms_private.att_people p join nwdcms_private.tenants t on t.id=p.institution_id left join nwdcms_private.student_profiles s on s.person_id=p.id
 left join nwdcms_private.school_classes c on c.id=s.class_id where p.id=p_id and p.person_type='student'
$$;

create function public.nwdcms_school_classes(p_institution_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t nwdcms_private.tenants;begin
 select * into t from nwdcms_private.tenants where id=p_institution_id and kind='school';
 if not found or not nwdcms_private.can_access(t.id,'personnel.read') then raise exception 'Forbidden' using errcode='42501';end if;
 return jsonb_build_object('institution_id',t.id,'district_id',t.district_id,'institution_name',t.name,'can_manage',nwdcms_private.can_access(t.id,'personnel.manage'),
  'classes',(select coalesce(jsonb_agg(nwdcms_private.class_json(c.id) order by nwdcms_private.grade_order(c.grade),upper(coalesce(c.section,''))),'[]') from nwdcms_private.school_classes c where c.institution_id=t.id),
  'teachers',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'designation',p.designation) order by p.name),'[]') from nwdcms_private.att_people p where p.institution_id=t.id and p.person_type='staff' and p.category='teacher' and p.inactive_from is null),
  'unassigned',(select count(*) from nwdcms_private.att_people p where p.institution_id=t.id and p.person_type='student' and p.inactive_from is null and not exists(select 1 from nwdcms_private.student_profiles s where s.person_id=p.id)));
end $$;

create function public.nwdcms_class_save(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;c nwdcms_private.school_classes;v_prior jsonb;v_id uuid:=nullif(p_input->>'class_id','')::uuid;
 v_grade text:=p_input->>'grade';v_section text:=nullif(upper(btrim(p_input->>'section')),'');v_teacher uuid:=nullif(p_input->>'class_teacher_id','')::uuid;
 v_capacity smallint:=nullif(p_input->>'capacity','')::smallint;v_room text:=nullif(btrim(p_input->>'room'),'');v_active boolean:=coalesce((p_input->>'active')::boolean,true);
begin
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind='school' for update;
 if not found or not nwdcms_private.can_access(t.id,'personnel.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('school.class',p_input);if v_prior is not null then return v_prior;end if;
 if nwdcms_private.grade_order(v_grade) is null or (v_section is not null and v_section !~ '^[A-Z0-9 ]{1,20}$') or (v_capacity is not null and v_capacity not between 1 and 150) or length(v_room)>40 then raise exception 'Complete the class details' using errcode='22023';end if;
 if v_teacher is not null and not exists(select 1 from nwdcms_private.att_people where id=v_teacher and institution_id=t.id and person_type='staff' and category='teacher' and inactive_from is null) then raise exception 'Choose a teacher of this school' using errcode='22023';end if;
 if v_id is null then
  if (p_input->>'expected_version')::integer is distinct from 0 then raise exception 'Invalid class version' using errcode='22023';end if;
  insert into nwdcms_private.school_classes(institution_id,district_id,grade,section,class_teacher_id,capacity,room,created_by) values(t.id,t.district_id,v_grade,v_section,v_teacher,v_capacity,v_room,auth.uid()) returning id into v_id;
 else
  select * into c from nwdcms_private.school_classes where id=v_id and institution_id=t.id for update;
  if not found then raise exception 'Forbidden' using errcode='42501';end if;
  if c.version is distinct from (p_input->>'expected_version')::integer then raise exception 'STALE_CLASS' using errcode='P1003';end if;
  if not v_active and exists(select 1 from nwdcms_private.student_profiles s join nwdcms_private.att_people p on p.id=s.person_id where s.class_id=c.id and s.leaving_date is null and p.inactive_from is null) then raise exception 'Move the students before closing the class' using errcode='22023';end if;
  update nwdcms_private.school_classes set grade=v_grade,section=v_section,class_teacher_id=v_teacher,capacity=v_capacity,room=v_room,active=v_active,version=version+1,updated_at=now() where id=c.id;
  -- Renaming a class renames it on the attendance list of every student in it.
  update nwdcms_private.att_people p set class_group=nwdcms_private.class_label(v_grade,v_section) from nwdcms_private.student_profiles s where s.person_id=p.id and s.class_id=c.id and p.class_group is distinct from nwdcms_private.class_label(v_grade,v_section);
 end if;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'school.class_saved',v_id,p_input->>'reason',jsonb_build_object('institution_id',t.id,'class',nwdcms_private.class_label(v_grade,v_section)));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.class_json(v_id));
end $$;

create function public.nwdcms_student_list(p_institution_id uuid,p_class_id uuid default null,p_search text default '',p_status text default 'current',p_page integer default 1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t nwdcms_private.tenants;v_rows jsonb;v_total integer;v_summary jsonb;begin
 select * into t from nwdcms_private.tenants where id=p_institution_id and kind='school';
 if not found or not nwdcms_private.can_access(t.id,'personnel.read') then raise exception 'Forbidden' using errcode='42501';end if;
 if p_page not between 1 and 10000 or length(p_search)>100 or p_status not in ('current','left','incomplete') then raise exception 'Invalid filters' using errcode='22023';end if;
 with scope as(
  select p.id,p.name,s.class_id,s.gender,s.person_id is not null as complete,(s.leaving_date is not null or p.inactive_from is not null) as left_school,
   nwdcms_private.grade_order(c.grade) as grade_rank,upper(coalesce(c.section,'')) as section_rank
  from nwdcms_private.att_people p left join nwdcms_private.student_profiles s on s.person_id=p.id left join nwdcms_private.school_classes c on c.id=s.class_id
  where p.institution_id=t.id and p.person_type='student'
  and (p_search='' or position(lower(p_search) in lower(p.name||' '||coalesce(s.admission_number,'')||' '||coalesce(s.father_name,'')||' '||coalesce(s.b_form,'')))>0)),
 picked as(select * from scope where (p_class_id is null or class_id=p_class_id) and case p_status when 'current' then not left_school when 'left' then left_school else not complete and not left_school end)
 select jsonb_build_object('current',(select count(*) from scope where not left_school),'boys',(select count(*) from scope where not left_school and gender='Male'),
   'girls',(select count(*) from scope where not left_school and gender='Female'),'left',(select count(*) from scope where left_school),'incomplete',(select count(*) from scope where not complete and not left_school)),
  (select count(*) from picked),
  (select coalesce(jsonb_agg(nwdcms_private.student_json(id) order by grade_rank nulls last,section_rank,name,id),'[]') from(select * from picked order by grade_rank nulls last,section_rank,name,id limit 20 offset (p_page-1)*20)q)
 into v_summary,v_total,v_rows;
 return jsonb_build_object('rows',v_rows,'total',v_total,'page',p_page,'page_size',20,'summary',v_summary);
end $$;

create function public.nwdcms_student_save(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;p nwdcms_private.att_people;s nwdcms_private.student_profiles;c nwdcms_private.school_classes;v_prior jsonb;
 v_id uuid:=nullif(p_input->>'person_id','')::uuid;v_today date:=(now() at time zone 'Asia/Karachi')::date;v_dob date:=(p_input->>'dob')::date;v_admitted date:=(p_input->>'admission_date')::date;
 v_number text:=upper(btrim(p_input->>'admission_number'));v_b_form text:=nullif(btrim(p_input->>'b_form'),'');v_guardian_cnic text:=nullif(btrim(p_input->>'guardian_cnic'),'');v_label text;
begin
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind='school' for update;
 if not found or not nwdcms_private.can_access(t.id,'personnel.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('school.student',p_input);if v_prior is not null then return v_prior;end if;
 select * into c from nwdcms_private.school_classes where id=(p_input->>'class_id')::uuid and institution_id=t.id;
 if not found then raise exception 'Choose a class of this school' using errcode='22023';end if;
 if length(btrim(p_input->>'name')) not between 2 and 200 or length(btrim(p_input->>'father_name')) not between 2 and 200 or p_input->>'gender' not in ('Male','Female')
  or v_dob is null or v_dob>v_today-interval '2 years' or v_dob<v_today-interval '30 years'
  or v_admitted is null or v_admitted>v_today or v_admitted<v_dob+interval '2 years'
  or v_number is null or v_number !~ '^[A-Z0-9/-]{1,30}$'
  or (v_b_form is not null and (v_b_form !~ '^[0-9]{5}-[0-9]{7}-[0-9]$' or replace(v_b_form,'-','') ~ '^([0-9])\1{12}$'))
  or (v_guardian_cnic is not null and (v_guardian_cnic !~ '^[0-9]{5}-[0-9]{7}-[0-9]$' or replace(v_guardian_cnic,'-','') ~ '^([0-9])\1{12}$'))
  or length(btrim(p_input->>'guardian_name')) not between 2 and 200 or p_input->>'guardian_relation' not in ('Father','Mother','Brother','Sister','Uncle','Grandfather','Grandmother','Other')
  or length(nullif(btrim(p_input->>'guardian_mobile'),'')) not between 7 and 24 or length(btrim(p_input->>'address')) not between 5 and 1000 or length(nullif(btrim(p_input->>'previous_school'),'')) not between 2 and 200
  then raise exception 'Complete the student information' using errcode='22023';end if;
 if v_id is not null then
  select * into p from nwdcms_private.att_people where id=v_id and institution_id=t.id and person_type='student' for update;
  if not found then raise exception 'Forbidden' using errcode='42501';end if;
  select * into s from nwdcms_private.student_profiles where person_id=v_id for update;
  if coalesce(s.version,0) is distinct from (p_input->>'expected_version')::integer then raise exception 'STALE_STUDENT' using errcode='P1003';end if;
  if s.leaving_date is not null or p.inactive_from is not null then raise exception 'Re-admit the student before editing' using errcode='22023';end if;
 elsif (p_input->>'expected_version')::integer is distinct from 0 then raise exception 'Invalid student version' using errcode='22023';end if;
 if not c.active and s.class_id is distinct from c.id then raise exception 'This class is closed' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(t.id::text||'admission:'||v_number,0));
 if exists(select 1 from nwdcms_private.student_profiles where institution_id=t.id and admission_number=v_number and person_id is distinct from v_id) then raise exception 'Admission number already used' using errcode='23505';end if;
 if v_b_form is not null then
  perform pg_advisory_xact_lock(hashtextextended(t.district_id::text||'student:'||v_b_form,0));
  if exists(select 1 from nwdcms_private.student_profiles where district_id=t.district_id and b_form=v_b_form and person_id is distinct from v_id) then raise exception 'B-Form already registered' using errcode='23505';end if;
 end if;
 v_label:=nwdcms_private.class_label(c.grade,c.section);
 if v_id is null then
  insert into nwdcms_private.att_people(institution_id,district_id,person_type,name,category,identifier,class_group,origin,active_from,created_by)
  values(t.id,t.district_id,'student',btrim(p_input->>'name'),'student',v_number,v_label,'registered',v_today,auth.uid()) returning id into v_id;
 else update nwdcms_private.att_people set name=btrim(p_input->>'name'),class_group=v_label,identifier=v_number where id=v_id;end if;
 insert into nwdcms_private.student_profiles(person_id,institution_id,district_id,class_id,admission_number,admission_date,father_name,b_form,dob,gender,guardian_name,guardian_relation,guardian_cnic,guardian_mobile,address,previous_school,updated_by)
 values(v_id,t.id,t.district_id,c.id,v_number,v_admitted,btrim(p_input->>'father_name'),v_b_form,v_dob,p_input->>'gender',btrim(p_input->>'guardian_name'),p_input->>'guardian_relation',v_guardian_cnic,nullif(btrim(p_input->>'guardian_mobile'),''),btrim(p_input->>'address'),nullif(btrim(p_input->>'previous_school'),''),auth.uid())
 on conflict(person_id) do update set class_id=excluded.class_id,admission_number=excluded.admission_number,admission_date=excluded.admission_date,father_name=excluded.father_name,b_form=excluded.b_form,dob=excluded.dob,gender=excluded.gender,
  guardian_name=excluded.guardian_name,guardian_relation=excluded.guardian_relation,guardian_cnic=excluded.guardian_cnic,guardian_mobile=excluded.guardian_mobile,address=excluded.address,previous_school=excluded.previous_school,
  version=student_profiles.version+1,updated_at=now(),updated_by=auth.uid();
 update nwdcms_private.att_days set state='draft',review_state='received',updated_at=now() where institution_id=t.id and attendance_date=v_today;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'school.student_saved',v_id,p_input->>'reason',jsonb_build_object('institution_id',t.id,'class',v_label,'version',coalesce(s.version,0)+1));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.student_json(v_id));
end $$;

-- A student who leaves keeps the record; the attendance list drops them from the day after.
create function public.nwdcms_student_status(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p nwdcms_private.att_people;s nwdcms_private.student_profiles;v_prior jsonb;v_today date:=(now() at time zone 'Asia/Karachi')::date;v_date date;v_action text:=p_input->>'action';
begin
 select * into p from nwdcms_private.att_people where id=(p_input->>'person_id')::uuid and person_type='student' for update;
 if not found or not nwdcms_private.can_access(p.institution_id,'personnel.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('school.student_status',p_input);if v_prior is not null then return v_prior;end if;
 select * into s from nwdcms_private.student_profiles where person_id=p.id for update;
 if not found then raise exception 'Complete the student record first' using errcode='22023';end if;
 if s.version is distinct from (p_input->>'expected_version')::integer then raise exception 'STALE_STUDENT' using errcode='P1003';end if;
 if v_action='leave' then
  v_date:=(p_input->>'leaving_date')::date;
  if s.leaving_date is not null or v_date is null or v_date>v_today or v_date<s.admission_date or p_input->>'leaving_reason' not in ('Transferred to another school','Left school','Completed school','Other') then raise exception 'Complete the leaving details' using errcode='22023';end if;
  update nwdcms_private.student_profiles set leaving_date=v_date,leaving_reason=p_input->>'leaving_reason',version=version+1,updated_at=now(),updated_by=auth.uid() where person_id=p.id;
  update nwdcms_private.att_people set inactive_from=greatest(v_date+1,active_from) where id=p.id;
 elsif v_action='readmit' then
  if s.leaving_date is null and p.inactive_from is null then raise exception 'The student is already on the roll' using errcode='22023';end if;
  if not exists(select 1 from nwdcms_private.school_classes where id=s.class_id and active) then raise exception 'This class is closed' using errcode='22023';end if;
  update nwdcms_private.student_profiles set leaving_date=null,leaving_reason=null,version=version+1,updated_at=now(),updated_by=auth.uid() where person_id=p.id;
  update nwdcms_private.att_people set inactive_from=null where id=p.id;
 else raise exception 'Invalid student action' using errcode='22023';end if;
 update nwdcms_private.att_days set state='draft',review_state='received',updated_at=now() where institution_id=p.institution_id and attendance_date=v_today;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'school.student_'||v_action,p.id,p_input->>'reason',jsonb_build_object('institution_id',p.institution_id,'leaving_date',v_date));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.student_json(p.id));
end $$;

revoke all on function nwdcms_private.class_label(text,text),nwdcms_private.grade_order(text) from public,anon,service_role;
grant execute on function nwdcms_private.class_label(text,text),nwdcms_private.grade_order(text) to authenticated;
revoke all on function public.nwdcms_school_classes(uuid),public.nwdcms_class_save(jsonb),public.nwdcms_student_list(uuid,uuid,text,text,integer),public.nwdcms_student_save(jsonb),public.nwdcms_student_status(jsonb) from public,anon,service_role;
grant execute on function public.nwdcms_school_classes(uuid),public.nwdcms_class_save(jsonb),public.nwdcms_student_list(uuid,uuid,text,text,integer),public.nwdcms_student_save(jsonb),public.nwdcms_student_status(jsonb) to authenticated;
insert into nwdcms_private.schema_versions(version) values(13);
notify pgrst,'reload schema';
