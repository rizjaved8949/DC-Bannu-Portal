-- Preserve uploaded registers and earlier daily totals. New records are named
-- attendance rosters, dated marks, submissions and audited correction requests.
create table nwdcms_private.att_settings(id boolean primary key default true check(id),start_date date not null);
insert into nwdcms_private.att_settings values(true,(now() at time zone 'Asia/Karachi')::date);
create table nwdcms_private.att_people(
 id uuid primary key default gen_random_uuid(),institution_id uuid not null,district_id uuid not null,
 person_type text not null check(person_type in ('staff','student')),name text not null check(length(btrim(name)) between 1 and 200),
 category text not null check(category in ('student','teacher','school_support','doctor','nurse','paramedic','administration','support','health_staff')),
 identifier text check(length(identifier) between 1 and 80),class_group text check(length(class_group) between 1 and 80),designation text,
 origin text not null check(origin in ('uploaded','registered')),source_staff_id uuid unique references nwdcms_private.staff_register(id),
 active_from date not null,inactive_from date,created_at timestamptz not null default now(),created_by uuid references auth.users(id),
 unique(id,institution_id,district_id),foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id),
 check((person_type='student' and category='student' and class_group is not null) or (person_type='staff' and category<>'student' and class_group is null)),
 check(inactive_from is null or inactive_from>=active_from)
);
create unique index att_person_identifier on nwdcms_private.att_people(institution_id,person_type,coalesce(class_group,''),identifier) where identifier is not null;
create index att_people_scope on nwdcms_private.att_people(institution_id,person_type,class_group,name,id);
create table nwdcms_private.att_days(
 id uuid primary key default gen_random_uuid(),institution_id uuid not null,district_id uuid not null,attendance_date date not null,
 state text not null default 'draft' check(state in ('draft','submitted')),review_state text not null default 'received' check(review_state in ('received','verified','rejected')),
 revision integer not null default 0,first_submitted_at timestamptz,last_submitted_at timestamptz,updated_at timestamptz not null default now(),
 unique(institution_id,attendance_date),unique(id,institution_id,district_id),foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id)
);
create table nwdcms_private.att_marks(
 id uuid primary key default gen_random_uuid(),day_id uuid not null,person_id uuid not null,institution_id uuid not null,district_id uuid not null,
 status text not null check(status in ('present','absent','late','leave','half_day','on_duty','holiday')),
 check_in time,check_out time,leaves_next_day boolean not null default false,remarks text not null default '' check(length(remarks)<=500),
 person_name text not null,person_type text not null,class_group text,designation text,
 version integer not null default 1,recorded_by uuid not null references auth.users(id),recorded_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id),updated_at timestamptz not null default now(),deleted_at timestamptz,
 unique(day_id,person_id),foreign key(day_id,institution_id,district_id) references nwdcms_private.att_days(id,institution_id,district_id),
 foreign key(person_id,institution_id,district_id) references nwdcms_private.att_people(id,institution_id,district_id),
 check((status not in ('absent','leave','holiday')) or (check_in is null and check_out is null and not leaves_next_day)),
 check(not leaves_next_day or (check_in is not null and check_out is not null)),
 check(check_in is null or check_out is null or leaves_next_day or check_out>=check_in)
);
create index att_marks_date on nwdcms_private.att_marks(day_id,person_type) where deleted_at is null;
create table nwdcms_private.att_changes(
 id bigint generated always as identity primary key,mark_id uuid not null references nwdcms_private.att_marks(id),institution_id uuid not null,district_id uuid not null,
 action text not null,version integer not null,before_value jsonb,after_value jsonb not null,reason text not null,
 actor_id uuid not null references auth.users(id),actor_name text not null,recorded_at timestamptz not null default now(),unique(mark_id,version),
 foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id)
);
create table nwdcms_private.att_submissions(
 id uuid primary key default gen_random_uuid(),day_id uuid not null references nwdcms_private.att_days(id),institution_id uuid not null,district_id uuid not null,
 revision integer not null,snapshot jsonb not null,submitted_by uuid not null references auth.users(id),submitted_at timestamptz not null default now(),
 unique(day_id,revision),foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id)
);
create table nwdcms_private.att_requests(
 id uuid primary key default gen_random_uuid(),mark_id uuid not null references nwdcms_private.att_marks(id),institution_id uuid not null,district_id uuid not null,
 expected_version integer not null,before_value jsonb not null,proposed jsonb not null,reason text not null check(length(btrim(reason)) between 8 and 500),
 state text not null default 'pending' check(state in ('pending','approved','rejected')),requested_by uuid not null references auth.users(id),requested_at timestamptz not null default now(),
 reviewed_by uuid references auth.users(id),reviewed_at timestamptz,decision_reason text,
 foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id)
);
create unique index att_pending_change on nwdcms_private.att_requests(mark_id) where state='pending';
create index att_day_history on nwdcms_private.att_days(attendance_date desc,institution_id);
create trigger att_changes_immutable before update or delete on nwdcms_private.att_changes for each row execute function nwdcms_private.immutable_audit();
create trigger att_submissions_immutable before update or delete on nwdcms_private.att_submissions for each row execute function nwdcms_private.immutable_audit();

-- Registration authority is scoped to the institution, never the uploaded source.
create or replace function nwdcms_private.capabilities(p_role text) returns text[] language sql immutable set search_path='' as $$
 select case when p_role='dc' then array['institutions.read','institutions.manage','personnel.read','personnel.manage','attendance.read','attendance.record','attendance.correct','attendance.approve','attendance.delete','attendance.restore','reports.export','accounts.manage','assignments.manage']
 when p_role='office_manage' then array['institutions.read','institutions.manage','personnel.read','personnel.manage','attendance.read','attendance.record','attendance.correct','attendance.approve','reports.export','accounts.manage']
 when p_role in ('office_view','institution_view') then array['institutions.read','personnel.read','attendance.read','reports.export']
 when p_role='institution_manage' then array['institutions.read','personnel.read','personnel.manage','attendance.read','attendance.record','reports.export'] else array[]::text[] end;
$$;
update nwdcms_private.memberships set permissions=array_append(permissions,'personnel.manage') where role_code='institution_manage' and not('personnel.manage'=any(permissions));

insert into nwdcms_private.att_people(institution_id,district_id,person_type,name,category,designation,origin,source_staff_id,active_from)
 select institution_id,district_id,'staff',name,'health_staff',designation,'uploaded',id,(select start_date from nwdcms_private.att_settings)
 from nwdcms_private.staff_register where institution_id is not null;
create function nwdcms_private.att_seed_staff() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.institution_id is not null then insert into nwdcms_private.att_people(institution_id,district_id,person_type,name,category,designation,origin,source_staff_id,active_from)
 values(new.institution_id,new.district_id,'staff',new.name,'health_staff',new.designation,'uploaded',new.id,greatest((now() at time zone 'Asia/Karachi')::date,(select start_date from nwdcms_private.att_settings))) on conflict(source_staff_id) do nothing; end if;
 update nwdcms_private.att_days set state='draft',review_state='received',updated_at=now() where institution_id=new.institution_id and attendance_date=(now() at time zone 'Asia/Karachi')::date;
 return new;
end $$;
create trigger att_source_staff after insert on nwdcms_private.staff_register for each row execute function nwdcms_private.att_seed_staff();

create function nwdcms_private.att_date(p_date date) returns void language plpgsql stable set search_path='' as $$
begin if p_date is null or p_date<(select start_date from nwdcms_private.att_settings) or p_date>(now() at time zone 'Asia/Karachi')::date then raise exception 'ATT_DATE' using errcode='P1005';end if;end $$;
create function nwdcms_private.att_payload(p jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare v_status text:=p->>'status';v_in time;v_out time;v_next boolean:=coalesce((p->>'leaves_next_day')::boolean,false);
begin
 if v_status is null or v_status not in ('present','absent','late','leave','half_day','on_duty','holiday') or length(coalesce(p->>'remarks',''))>500 then raise exception 'Invalid attendance' using errcode='22023';end if;
 if (p->>'check_in' is not null and p->>'check_in' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') or (p->>'check_out' is not null and p->>'check_out' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then raise exception 'Invalid manual time' using errcode='22023';end if;
 v_in:=(p->>'check_in')::time;v_out:=(p->>'check_out')::time;
 if (v_status in ('absent','leave','holiday') and (v_in is not null or v_out is not null or v_next)) or (v_next and (v_in is null or v_out is null)) or (v_in is not null and v_out is not null and v_out<v_in and not v_next) then raise exception 'Invalid manual times' using errcode='22023';end if;
 return jsonb_build_object('status',v_status,'check_in',case when v_in is null then null else to_char(v_in,'HH24:MI') end,'check_out',case when v_out is null then null else to_char(v_out,'HH24:MI') end,'leaves_next_day',v_next,'remarks',coalesce(p->>'remarks',''));
end $$;
create function nwdcms_private.att_mark_value(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('status',m.status,'check_in',case when m.check_in is null then null else to_char(m.check_in,'HH24:MI') end,'check_out',case when m.check_out is null then null else to_char(m.check_out,'HH24:MI') end,'leaves_next_day',m.leaves_next_day,'remarks',m.remarks) from nwdcms_private.att_marks m where id=p_id;
$$;
create function nwdcms_private.att_day_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',d.id,'institution_id',d.institution_id,'district_id',d.district_id,'institution_name',t.name,'kind',t.kind,'attendance_date',d.attendance_date,
 'state',d.state,'review_state',d.review_state,'revision',d.revision,'last_submitted_at',d.last_submitted_at,'updated_at',d.updated_at,
 'total',q.total,'marked',q.marked,'present',q.present,'absent',q.absent,'late',q.late,'leave',q.leave_count,'half_day',q.half_day,'on_duty',q.on_duty,'holiday',q.holiday,
 'can_review',nwdcms_private.can_access(d.institution_id,'attendance.approve'))
 from nwdcms_private.att_days d join nwdcms_private.tenants t on t.id=d.institution_id cross join lateral(
 select count(*) as total,count(m.id) filter(where m.deleted_at is null) as marked,
 count(*) filter(where m.deleted_at is null and m.status='present') as present,count(*) filter(where m.deleted_at is null and m.status='absent') as absent,
 count(*) filter(where m.deleted_at is null and m.status='late') as late,count(*) filter(where m.deleted_at is null and m.status='leave') as leave_count,
 count(*) filter(where m.deleted_at is null and m.status='half_day') as half_day,count(*) filter(where m.deleted_at is null and m.status='on_duty') as on_duty,count(*) filter(where m.deleted_at is null and m.status='holiday') as holiday
 from nwdcms_private.att_people p left join nwdcms_private.att_marks m on m.day_id=d.id and m.person_id=p.id
 where p.institution_id=d.institution_id and p.active_from<=d.attendance_date and (p.inactive_from is null or p.inactive_from>d.attendance_date))q where d.id=p_id;
$$;
create function nwdcms_private.att_write(p_id uuid,p_value jsonb,p_reason text,p_action text) returns void language plpgsql security definer set search_path='' as $$
declare v_old nwdcms_private.att_marks;v_new nwdcms_private.att_marks;v_name text;
begin
 select * into v_old from nwdcms_private.att_marks where id=p_id for update;
 if p_action='remove' then update nwdcms_private.att_marks set deleted_at=now(),version=version+1,updated_by=auth.uid(),updated_at=now() where id=p_id;
 elsif p_action='restore' then update nwdcms_private.att_marks set deleted_at=null,version=version+1,updated_by=auth.uid(),updated_at=now() where id=p_id;
 else update nwdcms_private.att_marks set status=p_value->>'status',check_in=(p_value->>'check_in')::time,check_out=(p_value->>'check_out')::time,leaves_next_day=(p_value->>'leaves_next_day')::boolean,remarks=p_value->>'remarks',version=version+1,updated_by=auth.uid(),updated_at=now() where id=p_id;end if;
 select * into v_new from nwdcms_private.att_marks where id=p_id;
 select display_name into v_name from nwdcms_private.profiles where user_id=auth.uid();
 insert into nwdcms_private.att_changes(mark_id,institution_id,district_id,action,version,before_value,after_value,reason,actor_id,actor_name)
 values(p_id,v_new.institution_id,v_new.district_id,p_action,v_new.version,to_jsonb(v_old),to_jsonb(v_new),p_reason,auth.uid(),v_name);
 update nwdcms_private.att_days set updated_at=now(),review_state='received',state=case when p_action='remove' then 'draft' else state end where id=v_new.day_id;
end $$;

create function public.nwdcms_att_names(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;r jsonb;v_prior jsonb;v_category text;v_type text;v_count integer:=0;v_class text;
begin
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind in ('school','hospital') for update;
 if not found or not nwdcms_private.can_access(t.id,'personnel.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('attendance.names',p_input);if v_prior is not null then return v_prior;end if;
 v_category:=p_input->>'category';v_type:=case when v_category='student' then 'student' else 'staff' end;v_class:=nullif(btrim(p_input->>'class_group'),'');
 if v_category is null or (t.kind='school' and v_category not in ('student','teacher','school_support')) or (t.kind='hospital' and v_category not in ('doctor','nurse','paramedic','administration','support','health_staff')) or (v_type='student' and v_class is null) or (v_type='staff' and v_class is not null) or jsonb_typeof(p_input->'people') is distinct from 'array' or jsonb_array_length(p_input->'people') not between 1 and 100 then raise exception 'Invalid names list' using errcode='22023';end if;
 for r in select value from jsonb_array_elements(p_input->'people') loop
 insert into nwdcms_private.att_people(institution_id,district_id,person_type,name,category,identifier,class_group,designation,origin,active_from,created_by)
 values(t.id,t.district_id,v_type,btrim(r->>'name'),v_category,nullif(btrim(r->>'identifier'),''),v_class,nullif(btrim(p_input->>'designation'),''),'registered',(now() at time zone 'Asia/Karachi')::date,auth.uid());v_count:=v_count+1;
 end loop;
 update nwdcms_private.att_days set state='draft',review_state='received',updated_at=now() where institution_id=t.id and attendance_date=(now() at time zone 'Asia/Karachi')::date;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'attendance.names_added',t.id,p_input->>'reason',jsonb_build_object('count',v_count,'category',v_category,'class',v_class));
 return nwdcms_private.finish_operation(p_input,jsonb_build_object('added',v_count));
end $$;
create function public.nwdcms_att_archive_name(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p nwdcms_private.att_people;v_prior jsonb;
begin
 select * into p from nwdcms_private.att_people where id=(p_input->>'person_id')::uuid for update;
 if not found or not nwdcms_private.can_access(p.institution_id,'personnel.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('attendance.name_archived',p_input);if v_prior is not null then return v_prior;end if;
 update nwdcms_private.att_people set inactive_from=coalesce(inactive_from,(now() at time zone 'Asia/Karachi')::date+1) where id=p.id;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,old_value,new_value) values(auth.uid(),'attendance.name_archived',p.id,p_input->>'reason',jsonb_build_object('inactive_from',p.inactive_from),jsonb_build_object('inactive_from',coalesce(p.inactive_from,(now() at time zone 'Asia/Karachi')::date+1)));
 return nwdcms_private.finish_operation(p_input,jsonb_build_object('saved',true));
end $$;
create function public.nwdcms_att_save(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;d nwdcms_private.att_days;p nwdcms_private.att_people;m nwdcms_private.att_marks;r jsonb;v_value jsonb;v_prior jsonb;v_saved integer:=0;v_requests integer:=0;v_id uuid;v_name text;v_reason text:=btrim(coalesce(p_input->>'reason',''));v_date date:=(p_input->>'attendance_date')::date;
begin
 perform nwdcms_private.att_date(v_date);
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind in ('school','hospital') for update;
 if not found or not nwdcms_private.can_access(t.id,'attendance.record') then raise exception 'Forbidden' using errcode='42501';end if;
 if jsonb_typeof(p_input->'rows') is distinct from 'array' or jsonb_array_length(p_input->'rows') not between 1 and 100 then raise exception 'Invalid marks' using errcode='22023';end if;
 -- The operation journal requires a reason; the API uses an explicit initial-save description.
 v_prior:=nwdcms_private.prior_operation('attendance.save',p_input);if v_prior is not null then return v_prior;end if;
 insert into nwdcms_private.att_days(institution_id,district_id,attendance_date) values(t.id,t.district_id,v_date) on conflict(institution_id,attendance_date) do nothing;
 select * into d from nwdcms_private.att_days where institution_id=t.id and attendance_date=v_date for update;
 select display_name into v_name from nwdcms_private.profiles where user_id=auth.uid();
 if (select count(distinct(value->>'person_id')) from jsonb_array_elements(p_input->'rows'))<>jsonb_array_length(p_input->'rows') then raise exception 'Duplicate person in page' using errcode='22023';end if;
 for r in select value from jsonb_array_elements(p_input->'rows') loop
 select * into p from nwdcms_private.att_people where id=(r->>'person_id')::uuid and institution_id=t.id and active_from<=v_date and (inactive_from is null or inactive_from>v_date);
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 v_value:=nwdcms_private.att_payload(r);
 select * into m from nwdcms_private.att_marks where day_id=d.id and person_id=p.id for update;
 if found then
 if m.version is distinct from (r->>'expected_version')::integer then raise exception 'ATT_STALE' using errcode='P1003';end if;
 if m.deleted_at is not null then raise exception 'ATT_REMOVED' using errcode='P1006';end if;
 if nwdcms_private.att_mark_value(m.id)=v_value then continue;end if;
 if coalesce((p_input->>'correction_confirmed')::boolean,false) is not true or length(v_reason) not between 8 and 500 then raise exception 'ATT_REASON' using errcode='P1002';end if;
 if d.first_submitted_at is not null and not nwdcms_private.can_access(t.id,'attendance.correct') then
 insert into nwdcms_private.att_requests(mark_id,institution_id,district_id,expected_version,before_value,proposed,reason,requested_by) values(m.id,t.id,t.district_id,m.version,nwdcms_private.att_mark_value(m.id),v_value,v_reason,auth.uid());v_requests:=v_requests+1;
 else perform nwdcms_private.att_write(m.id,v_value,v_reason,'correct');v_saved:=v_saved+1;end if;
 else
 if (r->>'expected_version')::integer is distinct from 0 then raise exception 'ATT_STALE' using errcode='P1003';end if;
 if d.first_submitted_at is not null and p.created_at<=d.first_submitted_at and not nwdcms_private.can_access(t.id,'attendance.correct') then raise exception 'ATT_SENT' using errcode='P1004';end if;
 insert into nwdcms_private.att_marks(day_id,person_id,institution_id,district_id,status,check_in,check_out,leaves_next_day,remarks,person_name,person_type,class_group,designation,recorded_by,updated_by)
 values(d.id,p.id,t.id,t.district_id,v_value->>'status',(v_value->>'check_in')::time,(v_value->>'check_out')::time,(v_value->>'leaves_next_day')::boolean,v_value->>'remarks',p.name,p.person_type,p.class_group,p.designation,auth.uid(),auth.uid()) returning id into v_id;
 insert into nwdcms_private.att_changes(mark_id,institution_id,district_id,action,version,after_value,reason,actor_id,actor_name) select v_id,t.id,t.district_id,'record',1,to_jsonb(x),'Initial attendance entry',auth.uid(),v_name from nwdcms_private.att_marks x where id=v_id;v_saved:=v_saved+1;
 end if;
 end loop;
 update nwdcms_private.att_days set updated_at=now(),review_state=case when v_saved>0 then 'received' else review_state end where id=d.id;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'attendance.saved',t.id,v_reason,jsonb_build_object('date',v_date,'saved',v_saved,'requests',v_requests));
 return nwdcms_private.finish_operation(p_input,jsonb_build_object('saved',v_saved,'requests',v_requests));
end $$;
create function public.nwdcms_att_send(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare d nwdcms_private.att_days;v_date date:=(p_input->>'attendance_date')::date;v_prior jsonb;v_day jsonb;v_snapshot jsonb;
begin
 perform nwdcms_private.att_date(v_date);
 if not nwdcms_private.can_access((p_input->>'institution_id')::uuid,'attendance.record') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('attendance.send',p_input);if v_prior is not null then return v_prior;end if;
 perform 1 from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid for update;
 select * into d from nwdcms_private.att_days where institution_id=(p_input->>'institution_id')::uuid and attendance_date=v_date for update;
 if not found then raise exception 'ATT_EMPTY' using errcode='P1007';end if;
 if d.updated_at is distinct from (p_input->>'expected_updated_at')::timestamptz then raise exception 'ATT_STALE' using errcode='P1003';end if;
 if exists(select 1 from nwdcms_private.att_requests r join nwdcms_private.att_marks m on m.id=r.mark_id where m.day_id=d.id and r.state='pending') then raise exception 'ATT_PENDING' using errcode='P1009';end if;
 v_day:=nwdcms_private.att_day_json(d.id);
 if (v_day->>'total')::integer=0 then raise exception 'ATT_EMPTY' using errcode='P1007';end if;
 if (v_day->>'marked')::integer<>(v_day->>'total')::integer then raise exception 'ATT_INCOMPLETE' using errcode='P1001';end if;
 if d.state='submitted' then raise exception 'ATT_SENT' using errcode='P1004';end if;
 update nwdcms_private.att_days set state='submitted',review_state='received',revision=revision+1,first_submitted_at=coalesce(first_submitted_at,now()),last_submitted_at=now(),updated_at=now() where id=d.id;
 select coalesce(jsonb_agg(jsonb_build_object('mark_id',id,'version',version) order by id),'[]') into v_snapshot from nwdcms_private.att_marks where day_id=d.id and deleted_at is null;
 insert into nwdcms_private.att_submissions(day_id,institution_id,district_id,revision,snapshot,submitted_by) values(d.id,d.institution_id,d.district_id,d.revision+1,jsonb_build_object('totals',v_day,'marks',v_snapshot),auth.uid());
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'attendance.sent',d.institution_id,p_input->>'reason',jsonb_build_object('day_id',d.id,'revision',d.revision+1));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.att_day_json(d.id));
end $$;
create function public.nwdcms_att_review(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare d nwdcms_private.att_days;v_prior jsonb;
begin
 perform 1 from nwdcms_private.tenants where id=(select institution_id from nwdcms_private.att_days where id=(p_input->>'day_id')::uuid) for update;
 select * into d from nwdcms_private.att_days where id=(p_input->>'day_id')::uuid for update;
 if not found or not nwdcms_private.can_access(d.institution_id,'attendance.approve') then raise exception 'Forbidden' using errcode='42501';end if;
 if d.state<>'submitted' or p_input->>'decision' not in ('verified','rejected') then raise exception 'Invalid review' using errcode='22023';end if;
 v_prior:=nwdcms_private.prior_operation('attendance.review',p_input);if v_prior is not null then return v_prior;end if;
 if d.updated_at is distinct from (p_input->>'expected_updated_at')::timestamptz then raise exception 'ATT_STALE' using errcode='P1003';end if;
 update nwdcms_private.att_days set review_state=p_input->>'decision',updated_at=now() where id=d.id;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,old_value,new_value) values(auth.uid(),'attendance.reviewed',d.institution_id,p_input->>'reason',jsonb_build_object('review_state',d.review_state),jsonb_build_object('review_state',p_input->>'decision','day_id',d.id));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.att_day_json(d.id));
end $$;
create function public.nwdcms_att_decide_change(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r nwdcms_private.att_requests;m nwdcms_private.att_marks;v_prior jsonb;
begin
 perform 1 from nwdcms_private.tenants where id=(select institution_id from nwdcms_private.att_requests where id=(p_input->>'change_id')::uuid) for update;
 select * into r from nwdcms_private.att_requests where id=(p_input->>'change_id')::uuid for update;
 if not found or not nwdcms_private.can_access(r.institution_id,'attendance.approve') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('attendance.change_review',p_input);if v_prior is not null then return v_prior;end if;
 if r.state<>'pending' or p_input->>'decision' not in ('approved','rejected') then raise exception 'Invalid change review' using errcode='22023';end if;
 if p_input->>'decision'='approved' then
 select * into m from nwdcms_private.att_marks where id=r.mark_id for update;
 if m.version<>r.expected_version or m.deleted_at is not null then raise exception 'ATT_STALE' using errcode='P1003';end if;
 perform nwdcms_private.att_write(m.id,r.proposed,r.reason,'approved_correction');
 end if;
 update nwdcms_private.att_requests set state=p_input->>'decision',reviewed_by=auth.uid(),reviewed_at=now(),decision_reason=p_input->>'reason' where id=r.id;
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'attendance.change_decided',r.institution_id,p_input->>'reason',jsonb_build_object('change_id',r.id,'decision',p_input->>'decision'));
 return nwdcms_private.finish_operation(p_input,jsonb_build_object('saved',true));
end $$;
create function public.nwdcms_att_remove_restore(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare m nwdcms_private.att_marks;v_prior jsonb;v_action text:=p_input->>'action';
begin
 perform 1 from nwdcms_private.tenants where id=(select institution_id from nwdcms_private.att_marks where id=(p_input->>'mark_id')::uuid) for update;
 select * into m from nwdcms_private.att_marks where id=(p_input->>'mark_id')::uuid for update;
 if not found or v_action not in ('remove','restore') or not nwdcms_private.can_access(m.institution_id,case when v_action='remove' then 'attendance.delete' else 'attendance.restore' end) then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('attendance.'||v_action,p_input);if v_prior is not null then return v_prior;end if;
 if m.version is distinct from (p_input->>'expected_version')::integer then raise exception 'ATT_STALE' using errcode='P1003';end if;
 if (v_action='remove' and m.deleted_at is null) or (v_action='restore' and m.deleted_at is not null) then perform nwdcms_private.att_write(m.id,'{}',p_input->>'reason',v_action);end if;
 return nwdcms_private.finish_operation(p_input,jsonb_build_object('saved',true));
end $$;

do $$ declare t text;begin
 foreach t in array array['att_settings','att_people','att_days','att_marks','att_changes','att_submissions','att_requests'] loop
 execute format('alter table nwdcms_private.%I enable row level security',t);
 execute format('revoke all on nwdcms_private.%I from public,anon,authenticated',t);
 end loop;
 foreach t in array array['att_people','att_days','att_marks','att_changes','att_submissions','att_requests'] loop
 execute format('grant select on nwdcms_private.%I to authenticated',t);
 execute format('create policy attendance_scope on nwdcms_private.%I for select to authenticated using(nwdcms_private.can_access(institution_id,''attendance.read''))',t);
 end loop;
end $$;
revoke all on sequence nwdcms_private.att_changes_id_seq from public,anon,authenticated;
revoke all on all functions in schema nwdcms_private from public,anon,authenticated,service_role;
grant execute on function nwdcms_private.can_access(uuid,text,boolean) to authenticated;
do $$declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and left(p.proname,11)='nwdcms_att_' loop
 execute format('revoke all on function %s from public,anon,service_role',r.signature);execute format('grant execute on function %s to authenticated',r.signature);
 end loop;
end $$;
insert into nwdcms_private.schema_versions(version) values(5);
notify pgrst,'reload schema';
