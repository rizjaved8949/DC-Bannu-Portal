-- Scoped, read-only source details for each named health staff member.
create or replace function public.nwdcms_read_staff(p_search text default '',p_page integer default 1) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_count integer;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_page not between 1 and 10000 or length(p_search)>100 then raise exception 'Invalid filters' using errcode='22023'; end if;
 select count(*) into v_count from nwdcms_private.staff_register s where ((s.institution_id is not null and nwdcms_private.can_access(s.institution_id,'personnel.read')) or (s.institution_id is null and nwdcms_private.can_access(s.district_id,'personnel.read'))) and (p_search='' or position(lower(p_search) in lower(s.name||' '||coalesce(s.designation,'')))>0);
 select coalesce(jsonb_agg(q.row order by q.name,q.id),'[]') into v_rows from (
 select s.id,s.name,jsonb_build_object('id',s.id,'district_id',s.district_id,'name',s.name,'designation',s.designation,'contact',s.contact,'source_record',s.source_record,'institution_name',s.source_record->>'facilityName','institution_id',s.institution_id,'sub_division',s.sub_division,'tehsil',s.tehsil) as row from nwdcms_private.staff_register s
 where ((s.institution_id is not null and nwdcms_private.can_access(s.institution_id,'personnel.read')) or (s.institution_id is null and nwdcms_private.can_access(s.district_id,'personnel.read'))) and (p_search='' or position(lower(p_search) in lower(s.name||' '||coalesce(s.designation,'')))>0) order by s.name,s.id limit 20 offset (p_page-1)*20) q;
 return jsonb_build_object('rows',v_rows,'total',v_count,'page',p_page,'page_size',20);
end $$;

insert into nwdcms_private.schema_versions(version) values(4);
notify pgrst,'reload schema';
