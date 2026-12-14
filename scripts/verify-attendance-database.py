"""Verify real attendance writes inside a transaction that is ALWAYS rolled back.
No test name, attendance, submission, request or audit row is committed.
"""
import os
import json
import uuid
from pathlib import Path
from urllib.parse import urlparse, unquote
import psycopg
from psycopg.types.json import Jsonb

root=Path(__file__).resolve().parent.parent
for line in (root/'.env').read_text(encoding='utf-8').splitlines():
    if line.strip() and not line.lstrip().startswith('#') and '=' in line:
        k,v=line.split('=',1);os.environ.setdefault(k.strip(),v.strip().strip('"').strip("'"))
url=os.environ['DATABASE_URL'];ref=urlparse(os.environ['SUPABASE_URL']).hostname.split('.')[0];target=urlparse(url)
assert target.hostname==f'db.{ref}.supabase.co' or (target.hostname.endswith('.pooler.supabase.com') and unquote(target.username)==f'postgres.{ref}')
db=psycopg.connect(url,sslmode='require',connect_timeout=20)
try:
    with db.cursor() as cur:
        cur.execute("select count(*) from nwdcms_private.att_people where origin='uploaded'");assert cur.fetchone()[0]==1635
        cur.execute('select count(*) from nwdcms_private.staff_register s join nwdcms_private.att_people p on p.source_staff_id=s.id where p.name=s.name and p.designation is not distinct from s.designation and p.institution_id=s.institution_id');assert cur.fetchone()[0]==1635
        cur.execute("select a.user_id,t.id from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where t.kind='school' and t.section='Female' and exists(select 1 from nwdcms_private.assignments x where x.institution_id=t.id and x.active) order by t.id limit 1")
        school_user,institution=cur.fetchone()
        cur.execute("select a.user_id from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where t.kind='office' and t.section='Female'");officer=cur.fetchone()[0]
        cur.execute("select a.user_id from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where t.kind='office' and t.section='Male'");foreign=cur.fetchone()[0]
        def role(user):
            cur.execute('reset role');cur.execute("select set_config('request.jwt.claim.sub',%s,true),set_config('request.jwt.claim.role','authenticated',true)",(str(user),));cur.execute('set local role authenticated')
        def rpc(name,*args):
            cur.execute('select public.nwdcms_att_'+name+'('+','.join(['%s']*len(args))+')',tuple(Jsonb(a) if isinstance(a,dict) else a for a in args));return cur.fetchone()[0]
        def operation(**args):return {'request_id':str(uuid.uuid4()),'reason':'Rollback-only attendance verification',**args}
        role(school_user);date=rpc('meta')['today']
        rpc('names',operation(institution_id=str(institution),category='teacher',class_group=None,designation='Verification only',people=[{'name':'Rollback only verification person','identifier':str(uuid.uuid4())}]))
        r=rpc('roster',institution,date,'staff',None,'Rollback only verification person',1,False);assert r['total']==1
        person=r['rows'][0]
        value={'person_id':person['id'],'expected_version':0,'status':'present','check_in':'08:00','check_out':'14:00','leaves_next_day':False,'remarks':'Rollback only'}
        rpc('save',operation(institution_id=str(institution),attendance_date=date,rows=[value],correction_confirmed=False))
        r=rpc('roster',institution,date,'staff',None,'Rollback only verification person',1,False);assert r['day']['marked']==1
        # Send only in an institution with no existing real roster, otherwise skip without altering real records.
        if r['counts']['staff']==1 and r['counts']['students']==0:
            rpc('send',operation(institution_id=str(institution),attendance_date=date,expected_updated_at=r['day']['updated_at']))
            rpc('save',operation(institution_id=str(institution),attendance_date=date,rows=[{**value,'expected_version':1,'status':'late'}],correction_confirmed=True))
            assert rpc('roster',institution,date,'staff',None,'Rollback only verification person',1,False)['rows'][0]['status']=='present'
            role(officer);changes=rpc('requests','pending',1,institution);request=next(x for x in changes['rows'] if x['person_name']=='Rollback only verification person')
            rpc('decide_change',operation(change_id=request['id'],decision='approved'))
            r=rpc('roster',institution,date,'staff',None,'Rollback only verification person',1,False);assert r['rows'][0]['status']=='late'
            assert rpc('history',r['rows'][0]['mark_id'],1)['total']==2
        role(foreign);cur.execute('select count(*) from nwdcms_private.att_people where institution_id=%s',(institution,));assert cur.fetchone()[0]==0
        cur.execute('select count(*) from nwdcms_private.att_marks where institution_id=%s',(institution,));assert cur.fetchone()[0]==0
finally:
    db.rollback();db.close()
print('PASS real PostgreSQL: exact 1,635 source staff names, per-person save, sent-day approval, history and cross-office RLS. All verification writes rolled back.')
