"""Owner-authorized credential rotation. Secrets stay in ignored local files; never printed.

The prewritten plan makes interrupted Auth requests recoverable. Every issued password is
checked against Supabase's actual password hash before exports are replaced. No membership,
assignment, source record, attendance entry or Auth identity is recreated.
"""
import argparse
import csv
import json
import os
import re
import secrets
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,unquote
from urllib.request import Request,urlopen
from urllib.error import HTTPError,URLError
import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

ROOT=Path(__file__).resolve().parent.parent
parser=argparse.ArgumentParser()
mode=parser.add_mutually_exclusive_group()
mode.add_argument('--apply',action='store_true')
mode.add_argument('--verify-only',action='store_true')
args=parser.parse_args()
for line in (ROOT/'.env').read_text(encoding='utf-8').splitlines():
    if line.strip() and not line.lstrip().startswith('#') and '=' in line:
        k,v=line.split('=',1);os.environ.setdefault(k.strip(),v.strip().strip('"').strip("'"))
base=os.environ['SUPABASE_URL'].rstrip('/')
url=os.environ['DATABASE_URL'];ref=urlparse(base).hostname.split('.')[0];target=urlparse(url)
if not (target.hostname==f'db.{ref}.supabase.co' or (target.hostname.endswith('.pooler.supabase.com') and unquote(target.username)==f'postgres.{ref}')):
    raise SystemExit('Configured database and Auth project differ. No password changed.')
directory=ROOT/'private/credentials'
plan_path=directory/'readable-password-rotation.json'
dc_path=directory/'deputy-commissioner.json';office_path=directory/'offices.json';csv_path=directory/'institution-logins.csv'
dc=json.loads(dc_path.read_text(encoding='utf-8'));offices=json.loads(office_path.read_text(encoding='utf-8'))
with csv_path.open(encoding='utf-8',newline='') as stream:
    reader=csv.DictReader(stream);fields=reader.fieldnames;institutions=list(reader)
known={dc['username']:dc['password'],**{r['username']:r['password'] for r in offices.values()},**{r['username']:r['password'] for r in institutions}}
if len(known)!=1283 or len(institutions)!=1280:raise SystemExit('Incomplete credential inventory. No password changed.')
def atomic_json(path,value):
    temp=path.with_suffix(path.suffix+'.tmp')
    with temp.open('w',encoding='utf-8',newline='\n') as stream:
        json.dump(value,stream,ensure_ascii=False,indent=2);stream.write('\n');stream.flush();os.fsync(stream.fileno())
    os.replace(temp,path)
words=json.loads((ROOT/'src/lib/admin/password-words.json').read_text(encoding='utf-8'))
assert len(set(words))==len(words) and all(re.fullmatch('[A-Z][a-z]{4,}',word) for word in words)
def password():
    selected=secrets.SystemRandom().sample(words,3)
    return '-'.join(selected)+str(secrets.randbelow(9)+1)+'!'

try:
    with psycopg.connect(url,sslmode='require',connect_timeout=20,autocommit=True) as db:
        db.execute("select pg_advisory_lock(hashtextextended('nwdcms-owner-password-rotation',0))")
        records=db.execute("select a.user_id,a.tenant_id,a.username,t.kind,t.district_id,u.email,u.raw_app_meta_data from nwdcms_private.accounts a join nwdcms_private.tenants t on t.id=a.tenant_id join auth.users u on u.id=a.user_id where a.active order by (t.kind='district'),a.username").fetchall()
        if len(records)!=len(known) or {row[2] for row in records}!=set(known):raise SystemExit('Active Auth account inventory differs. No password changed.')
        if any(row[5]!=row[2]+'@accounts.nwdconnect.invalid' for row in records):raise SystemExit('Username-to-Auth mapping differs. No password changed.')
        actor=next(row[0] for row in records if row[3]=='district')
        if not args.apply and not args.verify_only:
            print('Prepared 1,283 existing account targets. Use --apply to rotate once, or --verify-only to check the saved issue. No credentials printed.')
            raise SystemExit(0)
        if plan_path.exists():
            plan=json.loads(plan_path.read_text(encoding='utf-8'))
            if plan['project']!=ref or {r['username'] for r in plan['accounts']}!=set(known):raise SystemExit('Saved rotation plan differs from this project/inventory.')
            if args.apply and plan.get('complete') and plan.get('scheme')!='three-words-one-digit':
                archive=directory/'password-issues'
                archive.mkdir(exist_ok=True)
                atomic_json(archive/(plan['batch_id']+'.json'),plan)
                plan=None
        else:
            if args.verify_only:raise SystemExit('No saved rotation plan exists.')
            plan=None
        if plan is None:
            issued=set();accounts=[]
            for user,tenant,username,kind,district,email,metadata in records:
                secret=password()
                while secret in issued:secret=password()
                issued.add(secret)
                accounts.append({'user_id':str(user),'tenant_id':str(tenant),'username':username,'kind':kind,'password':secret,'metadata':metadata or {},'updated':False})
            plan={'version':2,'scheme':'three-words-one-digit','project':ref,'batch_id':str(uuid.uuid4()),'created_at':datetime.now(timezone.utc).isoformat(),'complete':False,'accounts':accounts}
            atomic_json(directory/'before-readable-passwords.json',{'deputy_commissioner':dc,'offices':offices,'institutions':institutions})
            atomic_json(plan_path,plan)
        current={str(row[0]):row for row in records}
        if any(str(current.get(r['user_id'],[None,None,None])[1])!=r['tenant_id'] or current[r['user_id']][2]!=r['username'] for r in plan['accounts']):raise SystemExit('Saved account identity changed; reconcile before continuing.')
        admin_key=os.environ['SUPABASE_SERVICE_ROLE_KEY']
        def rotate(account):
            if (current[account['user_id']][6] or {}).get('nwdcms_owner_password_issue')==plan['batch_id']:return account
            payload=json.dumps({'password':account['password'],'app_metadata':{**(current[account['user_id']][6] or {}),'nwdcms_owner_password_issue':plan['batch_id']}}).encode()
            request=Request(base+'/auth/v1/admin/users/'+account['user_id'],data=payload,method='PUT',headers={'apikey':admin_key,'Authorization':'Bearer '+admin_key,'Content-Type':'application/json'})
            for attempt in range(6):
                try:
                    with urlopen(request,timeout=40) as response:result=json.load(response)
                    user=result.get('user',result)
                    if user.get('id')!=account['user_id'] or user.get('app_metadata',{}).get('nwdcms_owner_password_issue')!=plan['batch_id']:raise RuntimeError('Auth identity/issue confirmation failed')
                    return account
                except HTTPError as error:
                    if error.code not in (429,500,502,503,504):raise RuntimeError(f'Auth administrator request rejected (HTTP {error.code}). Credentials were not printed.') from None
                except (URLError,TimeoutError):pass
                time.sleep(min(2**attempt,10))
            raise RuntimeError('Auth administrator unavailable. Re-run --apply with the saved plan.')
        if args.apply and not plan['complete']:
            # Keep the current DC credential usable until the other accounts have finished.
            for district_only in [False,True]:
                targets=[r for r in plan['accounts'] if (r['kind']=='district')==district_only]
                for offset in range(0,len(targets),16):
                    with ThreadPoolExecutor(max_workers=4) as pool:
                        jobs=[pool.submit(rotate,r) for r in targets[offset:offset+16]]
                        failures=[]
                        for future in as_completed(jobs):
                            try:future.result()['updated']=True
                            except Exception as error:failures.append(error)
                    atomic_json(plan_path,plan)
                    if failures:raise RuntimeError(str(failures[0]))
                    print(f'Updated {sum(r["updated"] for r in plan["accounts"])} / {len(plan["accounts"])} existing accounts. No credentials printed.',flush=True)
        crypt_schema=db.execute("select n.nspname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname='crypt' and p.pronargs=2 order by n.nspname limit 1").fetchone()
        if not crypt_schema:raise SystemExit('Password hash verification function is unavailable. Do not issue the new PDF yet.')
        verified=0
        for offset in range(0,len(plan['accounts']),64):
            chunk=[{'id':r['user_id'],'password':r['password']} for r in plan['accounts'][offset:offset+64]]
            query=sql.SQL("select count(*) from auth.users u join jsonb_to_recordset(%s) r(id uuid,password text) on r.id=u.id where {}.crypt(r.password,u.encrypted_password)=u.encrypted_password and u.raw_app_meta_data->>'nwdcms_owner_password_issue'=%s").format(sql.Identifier(crypt_schema[0]))
            count=db.execute(query,(Jsonb(chunk),plan['batch_id'])).fetchone()[0]
            if count!=len(chunk):raise SystemExit('A password or Auth issue marker differs. Resume the saved rotation; no PDF was issued.')
            verified+=count
            print(f'Hash-verified {verified} / {len(plan["accounts"])} passwords.',flush=True)
        issued={r['username']:r['password'] for r in plan['accounts']}
        if args.verify_only:
            if issued!=known:raise SystemExit('Verified Auth credentials differ from the private exports. Reconcile the saved issue before generating PDFs.')
            print('PASS all 1,283 current password hashes and private exports match. Verification made no record or file changes.')
            raise SystemExit(0)
        dc['password']=issued[dc['username']]
        for row in offices.values():row['password']=issued[row['username']]
        for row in institutions:row['password']=issued[row['username']]
        atomic_json(dc_path,dc);atomic_json(office_path,offices)
        temp=csv_path.with_suffix('.csv.tmp')
        with temp.open('w',encoding='utf-8',newline='') as stream:
            writer=csv.DictWriter(stream,fieldnames=fields,quoting=csv.QUOTE_ALL);writer.writeheader();writer.writerows(institutions);stream.flush();os.fsync(stream.fileno())
        os.replace(temp,csv_path)
        with db.transaction(),db.pipeline():
            for account in plan['accounts']:
                db.execute("insert into nwdcms_private.audit(actor_id,action,target_id,reason,new_value) select %s,'account.owner_password_issue',%s,'Owner requested readable unique account passwords',%s where not exists(select 1 from nwdcms_private.audit where action='account.owner_password_issue' and target_id=%s and new_value->>'batch_id'=%s)",(actor,account['tenant_id'],Jsonb({'batch_id':plan['batch_id'],'scheme':plan['scheme'],'auth_user_id':account['user_id']}),account['tenant_id'],plan['batch_id']))
        plan['complete']=True;plan['verified_at']=datetime.now(timezone.utc).isoformat();atomic_json(plan_path,plan)
        print('PASS all 1,283 existing Auth passwords verified and private exports synchronized. Source records, memberships, assignments and attendance were preserved.')
except psycopg.Error as error:
    raise SystemExit(f'Database operation failed (SQLSTATE {error.sqlstate or "connection"}). Resume using the saved private plan. No credentials printed.') from None
except RuntimeError as error:
    raise SystemExit(str(error)) from None
