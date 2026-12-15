"""Read-only check that every authorized source row is reachable through paginated readers."""
import math
import json
import os
from pathlib import Path
from urllib.parse import urlparse, unquote
import psycopg
from psycopg.types.json import Jsonb

root = Path(__file__).resolve().parent.parent
for line in (root / '.env').read_text(encoding='utf-8').splitlines():
    if line.strip() and not line.lstrip().startswith('#') and '=' in line:
        key, value = line.split('=', 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
url = os.environ['DATABASE_URL']
ref = urlparse(os.environ['SUPABASE_URL']).hostname.split('.')[0]
target = urlparse(url)
assert target.hostname == f'db.{ref}.supabase.co' or (target.hostname.endswith('.pooler.supabase.com') and unquote(target.username) == f'postgres.{ref}')
with psycopg.connect(url, sslmode='require', connect_timeout=20) as db:
    with db.cursor() as cur:
        cur.execute('set transaction read only')
        cur.execute("select a.user_id,t.id,t.kind,t.section from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where a.active and t.kind in ('district','office') order by t.kind,t.section")
        actors = cur.fetchall()
        cur.execute("select id,name,kind,source_payload->'source_record' from nwdcms_private.tenants where kind in ('school','hospital')")
        sources = {str(i): (name, kind, record) for i,name,kind,record in cur.fetchall()}
        cur.execute('select id,name,institution_id,source_record from nwdcms_private.staff_register')
        staff = {str(i): (name,str(institution) if institution else None,record) for i,name,institution,record in cur.fetchall()}
        cur.execute('select office_id,institution_id from nwdcms_private.assignments where active')
        assignments = cur.fetchall()
        for user, tenant, kind, section in actors:
            allowed = set(sources) if kind == 'district' else {str(institution) for office,institution in assignments if office == tenant}
            cur.execute("select set_config('request.jwt.claim.sub',%s,true),set_config('request.jwt.claim.role','authenticated',true)",(str(user),))
            cur.execute('set local role authenticated')
            for institution_kind in ['school','hospital']:
                expected = {key:value for key,value in sources.items() if key in allowed and value[1] == institution_kind}
                cur.execute('select public.nwdcms_register_view(%s,p,50) from generate_series(1,%s) p',(Jsonb({'kind':institution_kind}),max(1,math.ceil(len(expected)/50))))
                pages = [row[0] for row in cur.fetchall()]
                rows = [row for page in pages for row in page['rows']]
                assert all(page['total'] == len(expected) for page in pages)
                assert len(rows) == len(expected) == len({row['id'] for row in rows}), 'Pagination omitted or duplicated an institution'
                assert {row['id']:(row['name'],row['kind'],row['source_record']) for row in rows} == expected, 'Displayed institution details differ from source'
            expected_staff = {key:value for key,value in staff.items() if value[1] in allowed or (value[1] is None and kind == 'district')}
            profile_keys = {(value[1],json.dumps({key:item for key,item in value[2].items() if key!='serial'},sort_keys=True)) for value in expected_staff.values()}
            cur.execute('select public.nwdcms_staff_view(%s,p,50) from generate_series(1,%s) p',(Jsonb({}),max(1,math.ceil(len(profile_keys)/50))))
            pages = [row[0] for row in cur.fetchall()]
            rows = [row for page in pages for row in page['rows']]
            assert all(page['total'] == len(profile_keys) and page['source_total']==len(expected_staff) for page in pages)
            assert len(rows)==len(profile_keys)==len({row['id'] for row in rows}), 'Duplicate profiles or missing profile page'
            original_rows = [(copy['id'],row['name'],row['institution_id'],{**row['source_record'],'serial':copy['serial']}) for row in rows for copy in row['source_rows']]
            assert len(original_rows)==len(expected_staff)==len({row[0] for row in original_rows}), 'Source copies omitted or duplicated'
            assert {key:(name,institution,record) for key,name,institution,record in original_rows}==expected_staff, 'Original HR copy details differ'
            cur.execute('reset role')
            print(f'PASS {kind}/{section or "district-wide"}: every authorized school, health facility and employee is reachable exactly once with complete source fields.',flush=True)
print('PASS all-page visibility verification completed read-only. No source, account or attendance records changed.')
