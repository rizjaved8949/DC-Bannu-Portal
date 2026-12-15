-- Read-only reference layouts. No source rows, reports or attendance are changed.
create function public.nwdcms_browse_register(p_filters jsonb default '{}',p_page integer default 1,p_size integer default 20)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_filters is null or jsonb_typeof(p_filters)<>'object' or p_page is null or p_page not between 1 and 10000 or p_size is null or p_size not in (10,20,50)
 or exists(select 1 from jsonb_each(p_filters) e where e.key not in ('kind','search','section','sub_division','tehsil','category','status','sort') or jsonb_typeof(e.value)<>'string' or length(e.value#>>'{}')>100)
 or coalesce(p_filters->>'kind','all') not in ('all','school','hospital') or coalesce(p_filters->>'section','') not in ('','Male','Female')
 or coalesce(p_filters->>'status','') not in ('','Functional','Non-functional','Closed') or coalesce(p_filters->>'sort','source') not in ('source','name','students','teachers')
 then raise exception 'Invalid filters' using errcode='22023'; end if;
 with scoped as materialized (
 select t.*,t.source_payload->'source_record' as src,coalesce(t.source_payload->'source_record'->>'level',t.source_payload->'source_record'->>'typeText',t.source_payload->'source_record'->>'type') as category
 from nwdcms_private.tenants t where t.kind in ('school','hospital') and nwdcms_private.can_access(t.id,'institutions.read')
 and (coalesce(p_filters->>'kind','all')='all' or t.kind=p_filters->>'kind')
 ), filtered as materialized (
 select * from scoped t where
 (coalesce(p_filters->>'search','')='' or position(lower(p_filters->>'search') in lower(t.name||' '||coalesce(t.code,'')||' '||coalesce(t.location,'')||' '||coalesce(src->>'principal','')||' '||coalesce(src->>'village','')||' '||coalesce(src->>'unionCouncil','')))>0)
 and (coalesce(p_filters->>'section','')='' or t.section=p_filters->>'section')
 and (coalesce(p_filters->>'sub_division','')='' or t.sub_division=p_filters->>'sub_division')
 and (coalesce(p_filters->>'tehsil','')='' or t.tehsil=p_filters->>'tehsil')
 and (coalesce(p_filters->>'category','')='' or t.category=p_filters->>'category')
 and (coalesce(p_filters->>'status','')='' or src->>'status'=p_filters->>'status')
 ), paged as (
 select id,row_number() over(order by
 case when p_filters->>'sort'='name' then name end,
 case when p_filters->>'sort' in ('students','teachers') then (src->>(p_filters->>'sort'))::numeric end desc nulls last,
 case when coalesce(p_filters->>'sort','source')='source' then (src->>'serial')::integer end nulls last,name,id) as ordinal
 from filtered
 ), groups as (
 select d.dimension,coalesce(d.name,'Not supplied') as name,count(*) as total from filtered t
 cross join lateral(values('sub_division',t.sub_division),('tehsil',t.tehsil),('category',t.category),('status',t.src->>'status'),('section',case when t.section in ('Male','Female') then t.section else null end)) d(dimension,name)
 group by d.dimension,d.name
 ), posts as (
 select d.name,count(*) filter(where d.sanctioned is not null and d.filled is not null) as known,
 sum(d.sanctioned) filter(where d.sanctioned is not null and d.filled is not null) as sanctioned,
 sum(d.filled) filter(where d.sanctioned is not null and d.filled is not null) as filled,
 sum(greatest(0,d.sanctioned-d.filled)) filter(where d.sanctioned is not null and d.filled is not null) as vacancies
 from filtered t cross join lateral(values
 ('Doctors',(src->>'doctorsSanctioned')::integer,(src->>'doctorsFilled')::integer),
 ('Paramedics',(src->>'paramedicsSanctioned')::integer,(src->>'paramedicsFilled')::integer),
 ('Support',(src->>'supportSanctioned')::integer,(src->>'supportFilled')::integer)) d(name,sanctioned,filled)
 where t.kind='hospital' group by d.name
 ), services as (
 select d.name,count(*) filter(where d.available=true) as available,count(*) filter(where d.available=false) as unavailable,count(*) filter(where d.available is null) as unknown
 from filtered t cross join lateral(values('Outpatient',(src->>'opd')::boolean),('Emergency',(src->>'emergency')::boolean),('Labour room',(src->>'labourRoom')::boolean),('Laboratory',(src->>'laboratory')::boolean),('Immunization',(src->>'epi')::boolean)) d(name,available)
 where t.kind='hospital' group by d.name
 )
 select jsonb_build_object(
 'rows',coalesce((select jsonb_agg(nwdcms_private.readable_tenant(id) order by ordinal) from (select * from paged order by ordinal limit p_size offset (p_page-1)*p_size) q),'[]'),
 'total',(select count(*) from filtered),'page',p_page,'page_size',p_size,
 'facets',jsonb_build_object('sub_division',coalesce((select jsonb_agg(v order by v) from(select distinct sub_division v from scoped where sub_division is not null)q),'[]'),
 'tehsil',coalesce((select jsonb_agg(v order by v) from(select distinct tehsil v from scoped where tehsil is not null and (coalesce(p_filters->>'sub_division','')='' or sub_division=p_filters->>'sub_division'))q),'[]'),
 'category',coalesce((select jsonb_agg(v order by v) from(select distinct category v from scoped where category is not null)q),'[]')),
 'snapshot',jsonb_build_object(
 'total',(select count(*) from filtered),'schools',(select count(*) from filtered where kind='school'),'hospitals',(select count(*) from filtered where kind='hospital'),
 'functional',(select count(*) from filtered where src->>'status'='Functional'),'nonfunctional',(select count(*) from filtered where src->>'status'='Non-functional'),'closed',(select count(*) from filtered where src->>'status'='Closed'),
 'students',(select sum((src->>'students')::integer) from filtered where kind='school'),'teachers',(select sum((src->>'teachers')::integer) from filtered where kind='school'),
 'student_records',(select count(*) from filtered where kind='school' and src->>'students' is not null),'teacher_records',(select count(*) from filtered where kind='school' and src->>'teachers' is not null),
 'coordinates',(select count(*) from filtered where src->>'lat' is not null and src->>'lng' is not null),
 'groups',coalesce((select jsonb_agg(to_jsonb(g) order by dimension,name) from groups g),'[]'),
 'posts',coalesce((select jsonb_agg(to_jsonb(p) order by name) from posts p),'[]'),
 'services',coalesce((select jsonb_agg(to_jsonb(s) order by name) from services s),'[]')
 )) into v_result;
 return v_result;
end $$;

create function public.nwdcms_browse_staff(p_filters jsonb default '{}',p_page integer default 1,p_size integer default 20)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
 if public.nwdcms_access_context() is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_filters is null or jsonb_typeof(p_filters)<>'object' or p_page is null or p_page not between 1 and 10000 or p_size is null or p_size not in (10,20,50)
 or exists(select 1 from jsonb_each(p_filters) e where e.key not in ('search','match','institution','sub_division','tehsil') or jsonb_typeof(e.value)<>'string' or length(e.value#>>'{}')>100)
 or coalesce(p_filters->>'match','all') not in ('all','linked','unmatched') then raise exception 'Invalid filters' using errcode='22023'; end if;
 with scoped as materialized (
 select * from nwdcms_private.staff_register s where
 ((s.institution_id is not null and nwdcms_private.can_access(s.institution_id,'personnel.read')) or (s.institution_id is null and nwdcms_private.can_access(s.district_id,'personnel.read')))
 and (coalesce(p_filters->>'institution','')='' or s.institution_id=(p_filters->>'institution')::uuid)
 ), filtered as materialized (
 select * from scoped s where
 (coalesce(p_filters->>'search','')='' or position(lower(p_filters->>'search') in lower(s.name||' '||coalesce(s.designation,'')||' '||coalesce(s.source_record->>'sourceFacilityName','')||' '||coalesce(s.contact,'')))>0)
 and (coalesce(p_filters->>'match','all')='all' or (p_filters->>'match'='linked' and institution_id is not null) or (p_filters->>'match'='unmatched' and institution_id is null))
 and (coalesce(p_filters->>'sub_division','')='' or sub_division=p_filters->>'sub_division')
 and (coalesce(p_filters->>'tehsil','')='' or tehsil=p_filters->>'tehsil')
 ) select jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'district_id',s.district_id,'name',s.name,'designation',s.designation,'contact',s.contact,'source_record',s.source_record,'institution_name',s.source_record->>'facilityName','institution_id',s.institution_id,'sub_division',s.sub_division,'tehsil',s.tehsil) order by s.name,s.id) from(select * from filtered order by name,id limit p_size offset (p_page-1)*p_size)s),'[]'),
 'total',(select count(*) from filtered),'linked',(select count(*) from scoped where institution_id is not null),'unmatched',(select count(*) from scoped where institution_id is null),'page',p_page,'page_size',p_size) into v_result;
 return v_result;
end $$;

revoke all on function public.nwdcms_browse_register(jsonb,integer,integer),public.nwdcms_browse_staff(jsonb,integer,integer) from public,anon,service_role;
grant execute on function public.nwdcms_browse_register(jsonb,integer,integer),public.nwdcms_browse_staff(jsonb,integer,integer) to authenticated;
insert into nwdcms_private.schema_versions(version) values(8);
notify pgrst,'reload schema';
