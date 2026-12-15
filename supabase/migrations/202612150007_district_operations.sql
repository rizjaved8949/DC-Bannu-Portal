-- Restore district operations without importing simulated preview records.
create table nwdcms_private.complaints(
 id uuid primary key default gen_random_uuid(),institution_id uuid not null,district_id uuid not null,
 title text not null check(length(btrim(title)) between 3 and 200),description text not null check(length(btrim(description)) between 10 and 4000),
 category text not null check(category in ('Staff attendance','Facilities','Public service','Conduct','Other')),
 priority text not null check(priority in ('Normal','High','Urgent')),state text not null default 'open' check(state in ('open','in_progress','resolved')),
 owner text check(length(owner) between 1 and 200),resolution text not null default '' check(length(resolution)<=2000),version integer not null default 1,
 created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(id,institution_id,district_id),foreign key(institution_id,district_id) references nwdcms_private.tenants(id,district_id)
);
create index complaints_scope on nwdcms_private.complaints(institution_id,created_at desc,id);
create table nwdcms_private.complaint_changes(
 id uuid primary key default gen_random_uuid(),complaint_id uuid not null,institution_id uuid not null,district_id uuid not null,
 version integer not null,before_value jsonb,after_value jsonb not null,reason text not null,actor_id uuid not null references auth.users(id),actor_name text not null,recorded_at timestamptz not null default now(),
 unique(complaint_id,version),foreign key(complaint_id,institution_id,district_id) references nwdcms_private.complaints(id,institution_id,district_id)
);
create trigger complaint_changes_immutable before update or delete on nwdcms_private.complaint_changes for each row execute function nwdcms_private.immutable_audit();
alter table nwdcms_private.complaints enable row level security;
alter table nwdcms_private.complaint_changes enable row level security;
revoke all on nwdcms_private.complaints,nwdcms_private.complaint_changes from public,anon,authenticated,service_role;
grant select on nwdcms_private.complaints,nwdcms_private.complaint_changes to authenticated;
create policy complaint_scope on nwdcms_private.complaints for select to authenticated using(nwdcms_private.can_access(institution_id,'institutions.read'));
create policy complaint_history_scope on nwdcms_private.complaint_changes for select to authenticated using(nwdcms_private.can_access(institution_id,'institutions.read'));

create function nwdcms_private.complaint_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'institution_id',c.institution_id,'district_id',c.district_id,'institution_name',t.name,'kind',t.kind,'title',c.title,'description',c.description,'category',c.category,'priority',c.priority,'state',c.state,'owner',c.owner,'resolution',c.resolution,'version',c.version,'created_at',c.created_at,'updated_at',c.updated_at,'can_manage',nwdcms_private.can_access(c.institution_id,'institutions.manage')) from nwdcms_private.complaints c join nwdcms_private.tenants t on t.id=c.institution_id where c.id=p_id;
$$;
create function public.nwdcms_read_complaints(p_page integer default 1,p_search text default '',p_state text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_count integer;v_rows jsonb;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_page not between 1 and 10000 or length(p_search)>100 or (p_state is not null and p_state not in ('open','in_progress','resolved')) then raise exception 'Invalid filters' using errcode='22023';end if;
 select count(*) into v_count from nwdcms_private.complaints c join nwdcms_private.tenants t on t.id=c.institution_id where nwdcms_private.can_access(c.institution_id,'institutions.read') and (p_state is null or c.state=p_state) and (p_search='' or position(lower(p_search) in lower(c.title||' '||t.name||' '||coalesce(c.owner,'')))>0);
 select coalesce(jsonb_agg(nwdcms_private.complaint_json(id) order by created_at desc,id),'[]') into v_rows from(select c.id,c.created_at from nwdcms_private.complaints c join nwdcms_private.tenants t on t.id=c.institution_id where nwdcms_private.can_access(c.institution_id,'institutions.read') and (p_state is null or c.state=p_state) and (p_search='' or position(lower(p_search) in lower(c.title||' '||t.name||' '||coalesce(c.owner,'')))>0) order by c.created_at desc,c.id limit 20 offset (p_page-1)*20)q;
 return jsonb_build_object('rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;
create function public.nwdcms_create_complaint(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;v_prior jsonb;v_id uuid;v_actor text;
begin
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind in ('school','hospital') for update;
 if not found or not nwdcms_private.can_access(t.id,'institutions.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('complaint.create',p_input);if v_prior is not null then return v_prior;end if;
 insert into nwdcms_private.complaints(institution_id,district_id,title,description,category,priority,owner,created_by) values(t.id,t.district_id,btrim(p_input->>'title'),btrim(p_input->>'description'),p_input->>'category',p_input->>'priority',nullif(btrim(p_input->>'owner'),''),auth.uid()) returning id into v_id;
 select display_name into v_actor from nwdcms_private.profiles where user_id=auth.uid();
 insert into nwdcms_private.complaint_changes(complaint_id,institution_id,district_id,version,after_value,reason,actor_id,actor_name) values(v_id,t.id,t.district_id,1,nwdcms_private.complaint_json(v_id),p_input->>'reason',auth.uid(),v_actor);
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'complaint.created',v_id,p_input->>'reason',jsonb_build_object('institution_id',t.id));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.complaint_json(v_id));
end $$;
create function public.nwdcms_update_complaint(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c nwdcms_private.complaints;v_prior jsonb;v_before jsonb;v_actor text;
begin
 select * into c from nwdcms_private.complaints where id=(p_input->>'complaint_id')::uuid for update;
 if not found or not nwdcms_private.can_access(c.institution_id,'institutions.manage') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('complaint.update',p_input);if v_prior is not null then return v_prior;end if;
 if c.version is distinct from (p_input->>'expected_version')::integer then raise exception 'Stale complaint' using errcode='P1003';end if;
 if p_input->>'state'='resolved' and length(btrim(coalesce(p_input->>'resolution','')))<10 then raise exception 'Explain the resolution' using errcode='22023';end if;
 v_before:=nwdcms_private.complaint_json(c.id);
 update nwdcms_private.complaints set state=p_input->>'state',owner=nullif(btrim(p_input->>'owner'),''),resolution=btrim(coalesce(p_input->>'resolution','')),version=version+1,updated_at=now() where id=c.id;
 select display_name into v_actor from nwdcms_private.profiles where user_id=auth.uid();
 insert into nwdcms_private.complaint_changes(complaint_id,institution_id,district_id,version,before_value,after_value,reason,actor_id,actor_name) values(c.id,c.institution_id,c.district_id,c.version+1,v_before,nwdcms_private.complaint_json(c.id),p_input->>'reason',auth.uid(),v_actor);
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,old_value,new_value) values(auth.uid(),'complaint.updated',c.id,p_input->>'reason',jsonb_build_object('state',c.state,'version',c.version),jsonb_build_object('state',p_input->>'state','version',c.version+1));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.complaint_json(c.id));
end $$;
create function public.nwdcms_complaint_history(p_id uuid,p_page integer default 1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c nwdcms_private.complaints;v_count integer;v_rows jsonb;
begin
 select * into c from nwdcms_private.complaints where id=p_id;
 if not found or not nwdcms_private.can_access(c.institution_id,'institutions.read') then raise exception 'Forbidden' using errcode='42501';end if;
 if p_page not between 1 and 10000 then raise exception 'Invalid page' using errcode='22023';end if;
 select count(*) into v_count from nwdcms_private.complaint_changes where complaint_id=c.id;
 select coalesce(jsonb_agg(q.row order by q.version desc),'[]') into v_rows from(select version,jsonb_build_object('version',version,'before_state',before_value->>'state','after_state',after_value->>'state','owner',after_value->>'owner','resolution',after_value->>'resolution','reason',reason,'actor_name',actor_name,'recorded_at',recorded_at) as row from nwdcms_private.complaint_changes where complaint_id=c.id order by version desc limit 20 offset (p_page-1)*20)q;
 return jsonb_build_object('institution_id',c.institution_id,'district_id',c.district_id,'rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;
-- Focused queue: submitted attendance still waiting for checking, never drafts.
create function public.nwdcms_att_review_days(p_from date,p_to date,p_institution_id uuid default null,p_page integer default 1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_count integer;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>93 or p_page not between 1 and 10000 then raise exception 'Invalid dates' using errcode='22023';end if;
 if p_institution_id is not null and not nwdcms_private.can_access(p_institution_id,'attendance.read') then raise exception 'Forbidden' using errcode='42501';end if;
 select count(*) into v_count from nwdcms_private.att_days where attendance_date between p_from and p_to and state='submitted' and review_state='received' and (p_institution_id is null or institution_id=p_institution_id) and nwdcms_private.can_access(institution_id,'attendance.read');
 select coalesce(jsonb_agg(nwdcms_private.att_day_json(id) order by attendance_date desc,updated_at desc,id),'[]') into v_rows from(select id,attendance_date,updated_at from nwdcms_private.att_days where attendance_date between p_from and p_to and state='submitted' and review_state='received' and (p_institution_id is null or institution_id=p_institution_id) and nwdcms_private.can_access(institution_id,'attendance.read') order by attendance_date desc,updated_at desc,id limit 20 offset (p_page-1)*20)q;
 return jsonb_build_object('rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;
revoke all on function nwdcms_private.complaint_json(uuid) from public,anon,authenticated,service_role;
revoke all on function public.nwdcms_read_complaints(integer,text,text),public.nwdcms_create_complaint(jsonb),public.nwdcms_update_complaint(jsonb),public.nwdcms_complaint_history(uuid,integer),public.nwdcms_att_review_days(date,date,uuid,integer) from public,anon,service_role;
grant execute on function public.nwdcms_read_complaints(integer,text,text),public.nwdcms_create_complaint(jsonb),public.nwdcms_update_complaint(jsonb),public.nwdcms_complaint_history(uuid,integer),public.nwdcms_att_review_days(date,date,uuid,integer) to authenticated;
insert into nwdcms_private.schema_versions(version) values(7);
notify pgrst,'reload schema';
