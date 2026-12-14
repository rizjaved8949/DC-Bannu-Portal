-- Additional structural checks; source classifications never create permissions.
-- An explicit assignment is still required, and gender-scoped offices cannot
-- receive an incompatible source section. Mixed offices can be explicitly assigned either.
create function nwdcms_private.validate_hierarchy() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind<>'district' and not exists(select 1 from nwdcms_private.tenants where id=new.district_id and kind='district') then raise exception 'Invalid district hierarchy' using errcode='23514'; end if;
 return new;
end $$;
create trigger tenant_hierarchy before insert or update on nwdcms_private.tenants for each row execute function nwdcms_private.validate_hierarchy();
create function nwdcms_private.validate_assignment() returns trigger language plpgsql security definer set search_path='' as $$
declare o nwdcms_private.tenants; t nwdcms_private.tenants;
begin
 select * into o from nwdcms_private.tenants where id=new.office_id;
 select * into t from nwdcms_private.tenants where id=new.institution_id;
 if o.kind is distinct from 'office' or t.kind not in ('school','hospital') or o.district_id is distinct from t.district_id or new.district_id is distinct from t.district_id
 or (new.active and o.section in ('Male','Female') and o.section is distinct from t.section) then raise exception 'Invalid institution assignment' using errcode='42501'; end if;
 return new;
end $$;
create trigger assignment_scope before insert or update on nwdcms_private.assignments for each row execute function nwdcms_private.validate_assignment();
create function nwdcms_private.validate_membership() returns trigger language plpgsql security definer set search_path='' as $$
declare t nwdcms_private.tenants;
begin
 select * into t from nwdcms_private.tenants where id=new.tenant_id;
 if (t.kind='district' and new.role_code<>'dc') or (t.kind='office' and new.role_code not in ('office_manage','office_view'))
 or (t.kind in ('school','hospital') and new.role_code not in ('institution_manage','institution_view'))
 or not(new.permissions <@ nwdcms_private.capabilities(new.role_code)) then raise exception 'Invalid role capability ceiling' using errcode='42501'; end if;
 return new;
end $$;
create trigger membership_scope before insert or update on nwdcms_private.memberships for each row execute function nwdcms_private.validate_membership();
create or replace function nwdcms_private.can_access(p_tenant uuid,p_permission text,p_managers_only boolean default false) returns boolean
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
 (mt.kind='office' and t.kind in ('school','hospital') and (mt.section not in ('Male','Female') or mt.section=t.section) and exists(select 1 from nwdcms_private.assignments a
 where a.office_id=mt.id and a.institution_id=t.id and a.district_id=t.district_id and a.active and p_permission=any(a.permissions)))))
$$;
-- NULL source fields remain NULL; the original reviewed payload remains immutable.
alter table nwdcms_private.tenants add constraint institution_source_required check(kind not in ('school','hospital') or (source_key is not null and external_id is not null and source_payload is not null and operational is not null));
revoke all on function nwdcms_private.validate_hierarchy(),nwdcms_private.validate_assignment(),nwdcms_private.validate_membership() from public,anon,authenticated,service_role;
insert into nwdcms_private.schema_versions(version) values(2);
notify pgrst,'reload schema';
