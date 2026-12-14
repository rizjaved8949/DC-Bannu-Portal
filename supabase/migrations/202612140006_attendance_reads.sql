create function public.nwdcms_att_meta() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501';end if;
 return jsonb_build_object('today',(now() at time zone 'Asia/Karachi')::date,'start_date',(select start_date from nwdcms_private.att_settings));
end $$;
create function public.nwdcms_att_roster(p_institution_id uuid,p_date date,p_type text default 'staff',p_class text default null,p_search text default '',p_page integer default 1,p_include_inactive boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_total integer;v_day uuid;v_classes jsonb;v_t nwdcms_private.tenants;v_counts jsonb;v_pending integer;
begin
 if not nwdcms_private.can_access(p_institution_id,'attendance.read') then raise exception 'Forbidden' using errcode='42501';end if;
 perform nwdcms_private.att_date(p_date);
 if p_type not in ('staff','student') or length(p_search)>100 or length(p_class)>80 or p_page not between 1 and 10000 then raise exception 'Invalid attendance filters' using errcode='22023';end if;
 select * into v_t from nwdcms_private.tenants where id=p_institution_id and kind in ('school','hospital');
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 select id into v_day from nwdcms_private.att_days where institution_id=p_institution_id and attendance_date=p_date;
 select count(*) into v_pending from nwdcms_private.att_requests r join nwdcms_private.att_marks m on m.id=r.mark_id where m.day_id=v_day and r.state='pending';
 select count(*) into v_total from nwdcms_private.att_people p where p.institution_id=p_institution_id and p.person_type=p_type and p.active_from<=p_date and (p_include_inactive or p.inactive_from is null or p.inactive_from>p_date) and (p_class is null or p.class_group=p_class) and (p_search='' or position(lower(p_search) in lower(p.name||' '||coalesce(p.identifier,'')))>0);
 select coalesce(jsonb_agg(q.row order by q.class_group nulls first,q.name,q.id),'[]') into v_rows from(
 select p.id,p.class_group,p.name,jsonb_build_object('id',p.id,'institution_id',p.institution_id,'district_id',p.district_id,'name',p.name,'person_type',p.person_type,'category',p.category,'identifier',p.identifier,'class_group',p.class_group,'designation',p.designation,'origin',p.origin,'inactive_from',p.inactive_from,
 'mark_id',m.id,'version',coalesce(m.version,0),'status',m.status,'check_in',case when m.check_in is null then null else to_char(m.check_in,'HH24:MI') end,'check_out',case when m.check_out is null then null else to_char(m.check_out,'HH24:MI') end,'leaves_next_day',coalesce(m.leaves_next_day,false),'remarks',coalesce(m.remarks,''),'deleted',m.deleted_at is not null,'saved_at',m.updated_at,
 'pending_change',exists(select 1 from nwdcms_private.att_requests r where r.mark_id=m.id and r.state='pending')) as row
 from nwdcms_private.att_people p left join nwdcms_private.att_marks m on m.person_id=p.id and m.day_id=v_day
 where p.institution_id=p_institution_id and p.person_type=p_type and p.active_from<=p_date and (p_include_inactive or p.inactive_from is null or p.inactive_from>p_date) and (p_class is null or p.class_group=p_class) and (p_search='' or position(lower(p_search) in lower(p.name||' '||coalesce(p.identifier,'')))>0)
 order by p.class_group nulls first,p.name,p.id limit 20 offset (p_page-1)*20)q;
 select coalesce(jsonb_agg(c.class_group order by c.class_group),'[]') into v_classes from (select distinct class_group from nwdcms_private.att_people where institution_id=p_institution_id and person_type='student' and active_from<=p_date and (inactive_from is null or inactive_from>p_date) order by class_group limit 1000)c;
 select jsonb_build_object('staff',count(*) filter(where person_type='staff'),'students',count(*) filter(where person_type='student')) into v_counts from nwdcms_private.att_people where institution_id=p_institution_id and active_from<=p_date and (inactive_from is null or inactive_from>p_date);
 return jsonb_build_object('institution_id',v_t.id,'district_id',v_t.district_id,'institution_name',v_t.name,'kind',v_t.kind,'attendance_date',p_date,'rows',v_rows,'total',v_total,'page',p_page,'page_size',20,'classes',v_classes,'counts',v_counts,'pending_changes',v_pending,'day',case when v_day is null then null else nwdcms_private.att_day_json(v_day) end,
 'can_record',nwdcms_private.can_access(v_t.id,'attendance.record'),'can_manage_names',nwdcms_private.can_access(v_t.id,'personnel.manage'),'can_correct',nwdcms_private.can_access(v_t.id,'attendance.correct'),'can_remove',nwdcms_private.can_access(v_t.id,'attendance.delete'),'can_restore',nwdcms_private.can_access(v_t.id,'attendance.restore'));
end $$;
create function public.nwdcms_att_summary(p_date date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501';end if;
 perform nwdcms_private.att_date(p_date);
 with scope as materialized(select id from nwdcms_private.tenants where kind in ('school','hospital') and nwdcms_private.can_access(id,'attendance.read')),
 people as materialized(select p.* from nwdcms_private.att_people p join scope s on s.id=p.institution_id where p.active_from<=p_date and (p.inactive_from is null or p.inactive_from>p_date)),
 marks as materialized(select m.* from nwdcms_private.att_marks m join nwdcms_private.att_days d on d.id=m.day_id join people p on p.id=m.person_id where d.attendance_date=p_date and m.deleted_at is null),
 days as materialized(select d.* from nwdcms_private.att_days d join scope s on s.id=d.institution_id where d.attendance_date=p_date)
 select jsonb_build_object('attendance_date',p_date,'institutions',(select count(*) from scope),'ready_institutions',(select count(distinct institution_id) from people),
 'listed',(select count(*) from people),'staff',(select count(*) from people where person_type='staff'),'students',(select count(*) from people where person_type='student'),
 'marked',(select count(*) from marks),'present',(select count(*) from marks where status='present'),'absent',(select count(*) from marks where status='absent'),'late',(select count(*) from marks where status='late'),'leave',(select count(*) from marks where status='leave'),
 'half_day',(select count(*) from marks where status='half_day'),'on_duty',(select count(*) from marks where status='on_duty'),'holiday',(select count(*) from marks where status='holiday'),
 'started',(select count(distinct institution_id) from marks),'submitted',(select count(*) from days where state='submitted'),'pending_review',(select count(*) from days where state='submitted' and review_state='received'),
 'pending_changes',(select count(*) from nwdcms_private.att_requests r join scope s on s.id=r.institution_id where r.state='pending')) into v_result;
 return v_result;
end $$;
create function public.nwdcms_att_days(p_from date,p_to date,p_institution_id uuid default null,p_page integer default 1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_count integer;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>93 or p_page not between 1 and 10000 then raise exception 'Invalid date range' using errcode='22023';end if;
 if p_institution_id is not null and not nwdcms_private.can_access(p_institution_id,'attendance.read') then raise exception 'Forbidden' using errcode='42501';end if;
 select count(*) into v_count from nwdcms_private.att_days where attendance_date between p_from and p_to and (p_institution_id is null or institution_id=p_institution_id) and nwdcms_private.can_access(institution_id,'attendance.read');
 select coalesce(jsonb_agg(nwdcms_private.att_day_json(id) order by attendance_date desc,updated_at desc,id),'[]') into v_rows from(select id,attendance_date,updated_at from nwdcms_private.att_days where attendance_date between p_from and p_to and (p_institution_id is null or institution_id=p_institution_id) and nwdcms_private.can_access(institution_id,'attendance.read') order by attendance_date desc,updated_at desc,id limit 20 offset (p_page-1)*20)q;
 return jsonb_build_object('rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;
create function public.nwdcms_att_requests(p_state text default 'pending',p_page integer default 1,p_institution_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_count integer;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_state not in ('pending','approved','rejected') or p_page not between 1 and 10000 then raise exception 'Invalid filters' using errcode='22023';end if;
 select count(*) into v_count from nwdcms_private.att_requests where state=p_state and (p_institution_id is null or institution_id=p_institution_id) and nwdcms_private.can_access(institution_id,'attendance.read');
 select coalesce(jsonb_agg(q.row order by q.requested_at desc,q.id),'[]') into v_rows from(
 select r.id,r.requested_at,jsonb_build_object('id',r.id,'mark_id',r.mark_id,'institution_id',r.institution_id,'district_id',r.district_id,'institution_name',t.name,'person_name',m.person_name,'attendance_date',d.attendance_date,'expected_version',r.expected_version,
 'before_value',r.before_value,'proposed',r.proposed,'reason',r.reason,'state',r.state,'requested_at',r.requested_at,'requested_by_name',p.display_name,'decision_reason',r.decision_reason,'can_decide',r.state='pending' and nwdcms_private.can_access(r.institution_id,'attendance.approve')) as row
 from nwdcms_private.att_requests r join nwdcms_private.att_marks m on m.id=r.mark_id join nwdcms_private.att_days d on d.id=m.day_id join nwdcms_private.tenants t on t.id=r.institution_id join nwdcms_private.profiles p on p.user_id=r.requested_by
 where r.state=p_state and (p_institution_id is null or r.institution_id=p_institution_id) and nwdcms_private.can_access(r.institution_id,'attendance.read') order by r.requested_at desc,r.id limit 20 offset (p_page-1)*20)q;
 return jsonb_build_object('rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;
create function public.nwdcms_att_history(p_mark_id uuid,p_page integer default 1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m nwdcms_private.att_marks;v_rows jsonb;v_count integer;
begin
 select * into m from nwdcms_private.att_marks where id=p_mark_id;
 if not found or not nwdcms_private.can_access(m.institution_id,'attendance.read') then raise exception 'Forbidden' using errcode='42501';end if;
 if p_page not between 1 and 10000 then raise exception 'Invalid page' using errcode='22023';end if;
 select count(*) into v_count from nwdcms_private.att_changes where mark_id=p_mark_id;
 select coalesce(jsonb_agg(q.row order by q.version desc),'[]') into v_rows from(select version,jsonb_build_object('version',version,'action',action,'before_value',before_value,'after_value',after_value,'reason',reason,'actor_name',actor_name,'recorded_at',recorded_at) as row from nwdcms_private.att_changes where mark_id=p_mark_id order by version desc limit 20 offset (p_page-1)*20)q;
 return jsonb_build_object('institution_id',m.institution_id,'district_id',m.district_id,'person_name',m.person_name,'rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;
-- The old totals remain readable; new entries must be named daily attendance.
revoke execute on function public.nwdcms_submit_report(jsonb) from authenticated;
revoke all on all functions in schema nwdcms_private from public,anon,authenticated,service_role;
grant execute on function nwdcms_private.can_access(uuid,text,boolean) to authenticated;
do $$declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and left(p.proname,11)='nwdcms_att_' loop
 execute format('revoke all on function %s from public,anon,service_role',r.signature);execute format('grant execute on function %s to authenticated',r.signature);
 end loop;
end $$;
insert into nwdcms_private.schema_versions(version) values(6);
notify pgrst,'reload schema';
