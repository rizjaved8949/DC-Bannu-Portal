"""Compare filtered display totals with independent Python calculations. Read-only."""
import json
import os
from pathlib import Path
from urllib.parse import urlparse,unquote
import psycopg
from psycopg.types.json import Jsonb
root=Path(__file__).resolve().parent.parent
for line in (root/'.env').read_text(encoding='utf-8').splitlines():
    if line.strip() and not line.lstrip().startswith('#') and '=' in line:
        k,v=line.split('=',1);os.environ.setdefault(k.strip(),v.strip().strip('"').strip("'"))
url=os.environ['DATABASE_URL'];ref=urlparse(os.environ['SUPABASE_URL']).hostname.split('.')[0];target=urlparse(url)
assert target.hostname==f'db.{ref}.supabase.co' or (target.hostname.endswith('.pooler.supabase.com') and unquote(target.username)==f'postgres.{ref}')
with psycopg.connect(url,sslmode='require',connect_timeout=20) as db:
    with db.cursor() as cur:
        cur.execute('set transaction read only')
        cur.execute("select a.user_id,t.id,t.kind,t.section from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where a.active and t.kind in ('district','office') order by t.kind,t.section")
        actors=cur.fetchall()
        cur.execute("select id,source_payload from nwdcms_private.tenants where kind in ('school','hospital')")
        sources={str(key):value for key,value in cur.fetchall()}
        cur.execute('select office_id,institution_id from nwdcms_private.assignments where active');assignments=cur.fetchall()
        cur.execute('select institution_id,source_record from nwdcms_private.staff_register')
        staff=[(str(institution) if institution else None,record) for institution,record in cur.fetchall()]
        cases=[{}, {'kind':'school','section':'Female','sub_division':'Miranshah','status':'Functional'}, {'kind':'hospital','section':'Male','tehsil':'Mirali','category':'THQ'}, {'kind':'school','category':'Primary','section':'Male','status':'Non-functional'}, {'kind':'school','search':'64025'}, {'kind':'hospital','search':'No institution matches this value'}]
        for user,tenant,kind,section in actors:
            allowed=set(sources) if kind=='district' else {str(institution) for office,institution in assignments if office==tenant}
            cur.execute("select set_config('request.jwt.claim.sub',%s,true),set_config('request.jwt.claim.role','authenticated',true)",(str(user),));cur.execute('set local role authenticated')
            for filters in cases:
                expected={}
                for key,r in sources.items():
                    if key not in allowed:continue
                    src=r['source_record']
                    if filters.get('kind','all') not in ('all',r['kind']):continue
                    if any(filters.get(field) and filters[field]!=r.get(field) for field in ['section','sub_division','tehsil']):continue
                    if filters.get('status') and filters['status']!=src.get('status'):continue
                    category=src.get('level') or src.get('typeText') or src.get('type')
                    if filters.get('category') and filters['category']!=category:continue
                    text=' '.join(str(value or '') for value in [r['name'],r.get('code'),r.get('location'),src.get('principal'),src.get('village'),src.get('unionCouncil')]).lower()
                    if filters.get('search','').lower() not in text:continue
                    expected[key]=r
                cur.execute('select public.nwdcms_register_view(%s,1,50)',(Jsonb(filters),));view=cur.fetchone()[0];snapshot=view['snapshot']
                assert view['total']==snapshot['total']==len(expected),'Filtered institution totals differ'
                assert all(row['id'] in expected for row in view['rows']),'Foreign filter row displayed'
                schools=[r['source_record'] for r in expected.values() if r['kind']=='school']
                assert snapshot['schools']==len(schools)
                assert snapshot['hospitals']==len(expected)-len(schools)
                for field in ['students','teachers']:
                    known=[r[field] for r in schools if r.get(field) is not None]
                    assert snapshot[field]==(sum(known) if known else None),'Unknown figures became zero or totals differ'
                linked=[(institution,record) for institution,record in staff if institution in expected]
                profiles={(institution,json.dumps({k:v for k,v in record.items() if k!='serial'},sort_keys=True)) for institution,record in linked}
                assert snapshot['staff_source_rows']==len(linked)
                assert snapshot['staff_profiles']==len(profiles),'Employee totals ignored filters or counted repeated source copies'
                assert snapshot['repeated_staff_rows']==len(linked)-len(profiles)
                assert sum(g['total'] for g in snapshot['groups'] if g['dimension']=='tehsil')==len(expected)
            cur.execute('reset role')
            print(f'PASS {kind}/{section or "district-wide"}: department, gender, area, category, status, search, empty results, enrollment and employee totals agree with source.',flush=True)
print('PASS 18 independent filtered source comparisons. No records modified.')
