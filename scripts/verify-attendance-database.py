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
        cur.execute("select a.user_id,t.id from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where t.kind='school' and t.section='Female' and not exists(select 1 from nwdcms_private.att_people p where p.institution_id=t.id) and exists(select 1 from nwdcms_private.assignments x where x.institution_id=t.id and x.active) order by t.id limit 1")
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
        rpc('names',operation(institution_id=str(institution),category='student',class_group='Verification class',designation=None,people=[{'name':'Rollback only verification student','identifier':str(uuid.uuid4())}]))
        student_roster=rpc('roster',institution,date,'student','Verification class','Rollback only verification student',1,False)
        assert student_roster['total']==1 and student_roster['counts']['students']==1
        student=student_roster['rows'][0]
        r=rpc('roster',institution,date,'staff',None,'Rollback only verification person',1,False);assert r['total']==1
        person=r['rows'][0]
        value={'person_id':person['id'],'expected_version':0,'status':'present','check_in':'08:00','check_out':'14:00','leaves_next_day':False,'remarks':'Rollback only'}
        rpc('save',operation(institution_id=str(institution),attendance_date=date,rows=[value],correction_confirmed=False))
        r=rpc('roster',institution,date,'staff',None,'Rollback only verification person',1,False);assert r['day']['marked']==1
        assert r['day']['absent']==0, 'Unmarked student was counted absent'
        cur.execute('savepoint incomplete_day')
        try:
            rpc('send',operation(institution_id=str(institution),attendance_date=date,expected_updated_at=r['day']['updated_at']))
            raise AssertionError('Incomplete student attendance was accepted')
        except psycopg.Error as error:
            assert error.sqlstate=='P1001'
            cur.execute('rollback to savepoint incomplete_day')
        rpc('save',operation(institution_id=str(institution),attendance_date=date,rows=[{**value,'person_id':student['id'],'status':'leave','check_in':None,'check_out':None}],correction_confirmed=False))
        r=rpc('roster',institution,date,'staff',None,'Rollback only verification person',1,False)
        assert r['counts']['staff']==1 and r['counts']['students']==1 and r['day']['marked']==2 and r['day']['leave']==1
        if r['counts']['staff']==1 and r['counts']['students']==1:
            rpc('send',operation(institution_id=str(institution),attendance_date=date,expected_updated_at=r['day']['updated_at']))
            rpc('save',operation(institution_id=str(institution),attendance_date=date,rows=[{**value,'expected_version':1,'status':'late'}],correction_confirmed=True))
            assert rpc('roster',institution,date,'staff',None,'Rollback only verification person',1,False)['rows'][0]['status']=='present'
            role(officer);changes=rpc('requests','pending',1,institution);request=next(x for x in changes['rows'] if x['person_name']=='Rollback only verification person')
            rpc('decide_change',operation(change_id=request['id'],decision='approved'))
            r=rpc('roster',institution,date,'staff',None,'Rollback only verification person',1,False);assert r['rows'][0]['status']=='late'
            assert rpc('history',r['rows'][0]['mark_id'],1)['total']==2
            rpc('review',operation(day_id=r['day']['id'],expected_updated_at=r['day']['updated_at'],decision='verified'))
            assert rpc('roster',institution,date,'student','Verification class','',1,False)['day']['review_state']=='verified'
            cur.execute('reset role')
            cur.execute("select a.user_id from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where t.kind='district' and a.active limit 1")
            district_user=cur.fetchone()[0]
            role(district_user)
            assert rpc('roster',institution,date,'student','Verification class','',1,False)['rows'][0]['status']=='leave'
        role(foreign);cur.execute('select count(*) from nwdcms_private.att_people where institution_id=%s',(institution,));assert cur.fetchone()[0]==0
        cur.execute('select count(*) from nwdcms_private.att_marks where institution_id=%s',(institution,));assert cur.fetchone()[0]==0
        cur.execute('reset role')
        cur.execute("select a.user_id,t.id from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id where t.kind='hospital' and a.active and exists(select 1 from nwdcms_private.att_people p where p.institution_id=t.id and p.origin='uploaded') and (select count(*) from nwdcms_private.att_people p where p.institution_id=t.id) between 1 and 20 and exists(select 1 from nwdcms_private.assignments x where x.institution_id=t.id and x.active) and not exists(select 1 from nwdcms_private.att_days d where d.institution_id=t.id and d.attendance_date=%s) order by t.id limit 1",(date,))
        hospital_user,hospital=cur.fetchone()
        role(hospital_user)
        hospital_roster=rpc('roster',hospital,date,'staff',None,'',1,False)
        employee=next(row for row in hospital_roster['rows'] if row['origin']=='uploaded')
        assert hospital_roster['total']==len(hospital_roster['rows']) and hospital_roster['total']>0
        rpc('save',operation(institution_id=str(hospital),attendance_date=date,rows=[{**value,'person_id':row['id'],'expected_version':row['version']} for row in hospital_roster['rows']],correction_confirmed=False))
        complete=rpc('roster',hospital,date,'staff',None,'',1,False)
        assert complete['day']['marked']==complete['day']['total']==hospital_roster['total']
        rpc('send',operation(institution_id=str(hospital),attendance_date=date,expected_updated_at=complete['day']['updated_at']))
        cur.execute('reset role')
        cur.execute('select a.user_id from nwdcms_private.assignments x join nwdcms_private.accounts a on a.tenant_id=x.office_id where x.institution_id=%s and x.active and a.active',(hospital,))
        health_officer=cur.fetchone()[0]
        role(health_officer)
        submitted=rpc('roster',hospital,date,'staff',None,'',1,False)
        assert submitted['day']['state']=='submitted'
        rpc('review',operation(day_id=submitted['day']['id'],expected_updated_at=submitted['day']['updated_at'],decision='verified'))
        role(district_user)
        checked=rpc('roster',hospital,date,'staff',None,employee['name'],1,False)
        assert any(row['id']==employee['id'] and row['status']=='present' for row in checked['rows'])
        assert checked['day']['review_state']=='verified'
        cur.execute('reset role')
        cur.execute('select count(*) from nwdcms_private.staff_register s join nwdcms_private.att_people p on p.source_staff_id=s.id where p.name=s.name and p.designation is not distinct from s.designation and p.institution_id=s.institution_id')
        assert cur.fetchone()[0]==1635
finally:
    db.rollback();db.close()
print('PASS real PostgreSQL: exact 1,635 linked source employees; complete school staff/student and hospital employee submission/review; incomplete-day rejection; correction approval, DC visibility, history and cross-office RLS. All verification writes rolled back.')
