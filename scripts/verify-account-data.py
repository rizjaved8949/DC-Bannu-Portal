"""Read-only remote register/account/RLS verification; print no credentials or records."""
import csv
import json
import os
from collections import Counter
from pathlib import Path
import psycopg

root=Path(__file__).resolve().parent.parent
for line in (root/'.env').read_text(encoding='utf-8').splitlines():
    if line.strip() and not line.lstrip().startswith('#') and '=' in line:
        key,value=line.split('=',1);os.environ.setdefault(key,value.strip().strip('"').strip("'"))
source=json.loads((root/'private/onboarding/institutions.json').read_text(encoding='utf-8'))
expected={r['source_key']:r for r in source['rows']}
with psycopg.connect(os.environ['DATABASE_URL'],sslmode='require') as db:
    with db.cursor() as cur:
        cur.execute('set transaction read only')
        cur.execute("select source_key,source_payload from nwdcms_private.tenants where kind in ('school','hospital')")
        actual=dict(cur.fetchall());assert actual==expected,'Remote source records differ from the reviewed register'
        staff_source=root/'private/onboarding/health-staff.json'
        if staff_source.is_file():
            expected_staff={row['serial']:row for row in json.loads(staff_source.read_text(encoding='utf-8'))}
            cur.execute('select source_serial,source_record from nwdcms_private.staff_register')
            assert dict(cur.fetchall())==expected_staff,'Original HR source records changed'
            assert len(expected_staff)==1871
        cur.execute('select t.kind,count(*) from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id group by t.kind')
        counts=dict(cur.fetchall());assert counts=={'district':1,'office':2,'school':950,'hospital':330},'Incomplete account counts'
        cur.execute("select count(*) from nwdcms_private.accounts a join auth.users u on u.id=a.user_id join nwdcms_private.profiles p on p.user_id=a.user_id where a.active and p.enabled and u.email_confirmed_at is not null and u.email=a.username||'@accounts.nwdconnect.invalid'")
        assert cur.fetchone()[0]==1283,'Auth mapping/activation mismatch'
        cur.execute("select count(*) from nwdcms_private.reservations where state<>'completed'");assert cur.fetchone()[0]==0,'Pending account operation requires reconciliation'
        cur.execute('select count(*) from nwdcms_private.operations where result is null');assert cur.fetchone()[0]==0,'Incomplete administrative operation'
        cur.execute("select o.section,count(*) from nwdcms_private.assignments a join nwdcms_private.tenants o on o.id=a.office_id where a.active group by o.section")
        assert dict(cur.fetchall())=={'Male':717,'Female':560},'Office allocations differ'
        cur.execute("select count(*) from nwdcms_private.tenants t where t.kind in ('school','hospital') and not exists(select 1 from nwdcms_private.assignments a where a.institution_id=t.id and a.active)")
        assert cur.fetchone()[0]==3,'Unexpected unassigned institutions'
        cur.execute("select a.user_id,t.id from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where t.kind='school' order by t.id limit 1")
        user,tenant=cur.fetchone()
        cur.execute("select set_config('request.jwt.claim.sub',%s,true),set_config('request.jwt.claim.role','authenticated',true)",(str(user),))
        cur.execute('set local role authenticated');cur.execute('select id from nwdcms_private.tenants');assert [r[0] for r in cur.fetchall()]==[tenant],'Real PostgreSQL RLS leaked another tenant'
        cur.execute('reset role')
        for office_section,expected_schools,expected_health in [('Male',472,245),('Female',478,82)]:
            cur.execute("select a.user_id from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where t.kind='office' and t.section=%s",(office_section,))
            office_user=cur.fetchone()[0]
            cur.execute("select set_config('request.jwt.claim.sub',%s,true)",(str(office_user),))
            cur.execute('set local role authenticated')
            cur.execute('select public.nwdcms_workspace_summary()')
            stats=cur.fetchone()[0]
            assert (stats['schools'],stats['hospitals'])==(expected_schools,expected_health),'Office dashboard leaked a different scope'
            cur.execute('select distinct section from nwdcms_private.tenants where kind in (\'school\',\'hospital\')')
            assert [r[0] for r in cur.fetchall()]==[office_section],'Direct office RLS leaked another gender/assignment'
            cur.execute('select count(*) from nwdcms_private.staff_register where institution_id is null')
            assert cur.fetchone()[0]==0,'Unmatched HR records leaked to an office'
            cur.execute('reset role')
print('PASS real database: 1283 active confirmed account mappings, 1280 exact source records, 1277 explicit office assignments, no pending operations, institution RLS isolation.')
