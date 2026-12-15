-- Direct database implementation authorized by the project owner on 14 Dec 2026.
-- Schema version 11. Repairs two gaps left by version 10.
--
-- 1. attendance.approve was granted by no role, yet nwdcms_att_review,
--    nwdcms_att_decide_change and nwdcms_review_report all require it, so no
--    submitted day or correction request could ever be decided. Reviewing is
--    oversight, not operational work: it returns to the office and the district.
--    Marking attendance stays with the institution alone.
-- 2. The complaint path was gated on institutions.manage, so institutions could
--    not report an issue while the district could file one. version 10 added
--    messages.submit and messages.manage for exactly this and never used them.
--    Filing moves to the institution; answering to the office and the district.
--
-- The district keeps both oversight permissions because 3 of 1,280 institutions
-- have no active office assignment and would otherwise have no reviewer at all.

create or replace function nwdcms_private.capabilities(p_role text) returns text[] language sql immutable set search_path='' as $$
 select case when p_role='dc' then array['institutions.read','institutions.manage','personnel.read','attendance.read','attendance.approve','reports.export','accounts.manage','assignments.manage','messages.manage']
 when p_role='office_manage' then array['institutions.read','institutions.manage','personnel.read','attendance.read','attendance.approve','reports.export','accounts.manage','designations.manage','messages.manage']
 when p_role in ('office_view','institution_view') then array['institutions.read','personnel.read','attendance.read','reports.export']
 when p_role='institution_manage' then array['institutions.read','personnel.read','personnel.manage','attendance.read','attendance.record','attendance.correct','attendance.delete','attendance.restore','reports.export','messages.submit'] else array[]::text[] end;
$$;

-- attendance.approve leaves the institution-only list: an office or the district
-- reviews what an institution submitted. designations.manage and messages.manage
-- additionally admit the district, not offices alone.
create or replace function nwdcms_private.can_access(p_tenant uuid,p_permission text,p_managers_only boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from nwdcms_private.profiles p
 join nwdcms_private.memberships m on m.user_id=p.user_id and m.active
 join nwdcms_private.accounts ua on ua.user_id=p.user_id and ua.active
 join nwdcms_private.tenants mt on mt.id=m.tenant_id and mt.active
 join nwdcms_private.tenants t on t.id=p_tenant and t.active and t.district_id=m.district_id
 join nwdcms_private.tenants d on d.id=t.district_id and d.kind='district' and d.active
 where p.user_id=auth.uid() and p.enabled and p_permission=any(m.permissions) and p_permission=any(nwdcms_private.capabilities(m.role_code))
 and (p_permission not in ('personnel.manage','attendance.record','attendance.correct','attendance.delete','attendance.restore','messages.submit') or (mt.kind in ('school','hospital') and mt.id=t.id))
 and (p_permission not in ('designations.manage','messages.manage') or mt.kind in ('office','district'))
 and ((mt.kind='district' and mt.id=t.district_id) or
 (not p_managers_only and mt.kind in ('office','school','hospital') and mt.id=t.id) or
 (mt.kind='office' and t.kind in ('school','hospital') and exists(select 1 from nwdcms_private.assignments a where a.office_id=mt.id and a.institution_id=t.id and a.district_id=t.district_id and a.active and p_permission=any(a.permissions)))))
$$;

update nwdcms_private.memberships set permissions=nwdcms_private.capabilities(role_code);
update nwdcms_private.assignments set permissions=nwdcms_private.capabilities(case when 'designations.manage'=any(permissions) or 'institutions.manage'=any(permissions) then 'office_manage' else 'office_view' end);

-- Institutions file reports; offices and the district answer them.
create or replace function public.nwdcms_create_complaint(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;v_prior jsonb;v_id uuid;v_actor text;
begin
 select * into t from nwdcms_private.tenants where id=(p_input->>'institution_id')::uuid and kind in ('school','hospital') for update;
 if not found or not nwdcms_private.can_access(t.id,'messages.submit') then raise exception 'Forbidden' using errcode='42501';end if;
 v_prior:=nwdcms_private.prior_operation('complaint.create',p_input);if v_prior is not null then return v_prior;end if;
 insert into nwdcms_private.complaints(institution_id,district_id,title,description,category,priority,owner,created_by) values(t.id,t.district_id,btrim(p_input->>'title'),btrim(p_input->>'description'),p_input->>'category',p_input->>'priority',nullif(btrim(p_input->>'owner'),''),auth.uid()) returning id into v_id;
 select display_name into v_actor from nwdcms_private.profiles where user_id=auth.uid();
 insert into nwdcms_private.complaint_changes(complaint_id,institution_id,district_id,version,after_value,reason,actor_id,actor_name) values(v_id,t.id,t.district_id,1,nwdcms_private.complaint_json(v_id),p_input->>'reason',auth.uid(),v_actor);
 insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) values(auth.uid(),'complaint.created',v_id,p_input->>'reason',jsonb_build_object('institution_id',t.id));
 return nwdcms_private.finish_operation(p_input,nwdcms_private.complaint_json(v_id));
end $$;
create or replace function public.nwdcms_update_complaint(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c nwdcms_private.complaints;v_prior jsonb;v_before jsonb;v_actor text;
begin
 select * into c from nwdcms_private.complaints where id=(p_input->>'complaint_id')::uuid for update;
 if not found or not nwdcms_private.can_access(c.institution_id,'messages.manage') then raise exception 'Forbidden' using errcode='42501';end if;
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

insert into nwdcms_private.schema_versions(version) values(11);
notify pgrst,'reload schema';
