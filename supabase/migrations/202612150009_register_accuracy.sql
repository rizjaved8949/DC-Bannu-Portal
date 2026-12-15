-- Read-only display projections. Preserve source rows and attendance identities.
create function nwdcms_private.filtered_register_ids(p_filters jsonb) returns setof uuid
language sql stable security definer set search_path='' as $$
 select t.id from nwdcms_private.tenants t
 where t.kind in ('school','hospital') and nwdcms_private.can_access(t.id,'institutions.read')
 and (coalesce(p_filters->>'kind','all')='all' or t.kind=p_filters->>'kind')
 and (coalesce(p_filters->>'section','')='' or t.section=p_filters->>'section')
 and (coalesce(p_filters->>'sub_division','')='' or t.sub_division=p_filters->>'sub_division')
 and (coalesce(p_filters->>'tehsil','')='' or t.tehsil=p_filters->>'tehsil')
 and (coalesce(p_filters->>'category','')='' or coalesce(t.source_payload->'source_record'->>'level',t.source_payload->'source_record'->>'typeText',t.source_payload->'source_record'->>'type')=p_filters->>'category')
 and (coalesce(p_filters->>'status','')='' or t.source_payload->'source_record'->>'status'=p_filters->>'status')
 and (coalesce(p_filters->>'search','')='' or position(lower(p_filters->>'search') in lower(t.name||' '||coalesce(t.code,'')||' '||coalesce(t.location,'')||' '||coalesce(t.source_payload->'source_record'->>'principal','')||' '||coalesce(t.source_payload->'source_record'->>'village','')||' '||coalesce(t.source_payload->'source_record'->>'unionCouncil','')))>0);
$$;

create function public.nwdcms_register_view(p_filters jsonb default '{}',p_page integer default 1,p_size integer default 20)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_base jsonb;v_staff jsonb;
begin
 -- Existing bounded reader validates every filter and verifies the active principal.
 v_base:=public.nwdcms_browse_register(p_filters,p_page,p_size);
 with scoped as materialized (
 select s.* from nwdcms_private.staff_register s
 where s.institution_id in(select nwdcms_private.filtered_register_ids(p_filters))
 and nwdcms_private.can_access(s.institution_id,'personnel.read')
 ) select jsonb_build_object('staff_source_rows',count(*),'staff_profiles',count(distinct (district_id,institution_id,source_record-'serial')),
 'repeated_staff_rows',count(*)-count(distinct (district_id,institution_id,source_record-'serial'))) into v_staff from scoped;
 return jsonb_set(v_base,'{snapshot}',(v_base->'snapshot')||v_staff);
end $$;

create function public.nwdcms_staff_view(p_filters jsonb default '{}',p_page integer default 1,p_size integer default 20)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;v_validate jsonb;
begin
 v_validate:=public.nwdcms_browse_staff(p_filters,1,p_size);
 if p_page is null or p_page not between 1 and 10000 then raise exception 'Invalid page' using errcode='22023';end if;
 with scoped as materialized (
 select s.* from nwdcms_private.staff_register s
 where ((s.institution_id is not null and nwdcms_private.can_access(s.institution_id,'personnel.read')) or (s.institution_id is null and nwdcms_private.can_access(s.district_id,'personnel.read')))
 and (coalesce(p_filters->>'institution','')='' or s.institution_id=(p_filters->>'institution')::uuid)
 and (coalesce(p_filters->>'search','')='' or position(lower(p_filters->>'search') in lower(s.name||' '||coalesce(s.designation,'')||' '||coalesce(s.source_record->>'sourceFacilityName','')||' '||coalesce(s.contact,'')))>0)
 and (coalesce(p_filters->>'match','all')='all' or (p_filters->>'match'='linked' and s.institution_id is not null) or (p_filters->>'match'='unmatched' and s.institution_id is null))
 and (coalesce(p_filters->>'sub_division','')='' or s.sub_division=p_filters->>'sub_division')
 and (coalesce(p_filters->>'tehsil','')='' or s.tehsil=p_filters->>'tehsil')
 ), grouped as materialized (
 select (array_agg(id order by source_serial,id))[1] as id,min(name) as name,
 jsonb_agg(jsonb_build_object('id',id,'serial',source_serial) order by source_serial,id) as source_rows
 from scoped group by district_id,institution_id,source_record-'serial'
 ), paged as (
 select g.*,s.district_id,s.designation,s.contact,s.source_record,s.institution_id,s.sub_division,s.tehsil
 from grouped g join scoped s on s.id=g.id order by g.name,g.id limit p_size offset (p_page-1)*p_size
 ) select jsonb_build_object(
 'rows',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'district_id',p.district_id,'name',p.name,'designation',p.designation,'contact',p.contact,'source_record',p.source_record,'institution_name',p.source_record->>'facilityName','institution_id',p.institution_id,'sub_division',p.sub_division,'tehsil',p.tehsil,'source_rows',p.source_rows) order by p.name,p.id) from paged p),'[]'),
 'total',(select count(*) from grouped),'source_total',(select count(*) from scoped),'repeated_rows',(select count(*) from scoped)-(select count(*) from grouped),
 'linked',(select count(*) from grouped g join scoped s on s.id=g.id where s.institution_id is not null),
 'unmatched',(select count(*) from grouped g join scoped s on s.id=g.id where s.institution_id is null),
 'page',p_page,'page_size',p_size) into v_result;
 return v_result;
end $$;

revoke all on function nwdcms_private.filtered_register_ids(jsonb) from public,anon,authenticated,service_role;
revoke all on function public.nwdcms_register_view(jsonb,integer,integer),public.nwdcms_staff_view(jsonb,integer,integer) from public,anon,service_role;
grant execute on function public.nwdcms_register_view(jsonb,integer,integer),public.nwdcms_staff_view(jsonb,integer,integer) to authenticated;
insert into nwdcms_private.schema_versions(version) values(9);
notify pgrst,'reload schema';
