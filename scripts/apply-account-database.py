"""Apply the reviewed additive migration without logging connection credentials."""
import hashlib
import os
import sys
from pathlib import Path
from urllib.parse import urlparse, unquote

import psycopg

ROOT = Path(__file__).resolve().parent.parent
MIGRATIONS = sorted((ROOT / 'supabase/migrations').glob('*.sql'))
for line in (ROOT / '.env').read_text(encoding='utf-8').splitlines():
    if line.strip() and not line.lstrip().startswith('#') and '=' in line:
        key, value = line.split('=', 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
url = os.environ.get('DATABASE_URL', '')
project = urlparse(os.environ.get('SUPABASE_URL', '')).hostname
connection = urlparse(url)
ref = project.split('.')[0] if project else ''
if not ref or not connection.hostname or not (connection.hostname == f'db.{ref}.supabase.co' or (connection.hostname.endswith('.pooler.supabase.com') and unquote(connection.username or '') == f'postgres.{ref}')):
    sys.exit('Database connection does not match the configured Supabase project. No changes applied.')
try:
    with psycopg.connect(url, sslmode='require', connect_timeout=20) as db:
        with db.cursor() as cur:
            cur.execute('select pg_advisory_xact_lock(hashtextextended(%s,0))', ('nwdcms-account-migration',))
            cur.execute("select count(*) from pg_tables where schemaname='public'")
            print(f'Connected to the matching project. Existing public tables: {cur.fetchone()[0]}; no table data exported.')
            cur.execute("select to_regclass('nwdcms_private.schema_versions')")
            exists = cur.fetchone()[0] is not None
            if not exists:
                cur.execute("select count(*) from pg_namespace where nspname='nwdcms_private'")
                collision = cur.fetchone()[0]
                cur.execute("select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and left(p.proname,7)='nwdcms_'")
                if collision or cur.fetchone()[0]:
                    sys.exit('Existing account objects found. Inspect and reconcile before applying; no changes made.')
            for version, migration in enumerate(MIGRATIONS, 1):
                sql = migration.read_text(encoding='utf-8')
                digest = hashlib.sha256(sql.encode('utf-8')).hexdigest()
                applied = None
                if exists:
                    cur.execute('select migration_sha256 from nwdcms_private.schema_versions where version=%s', (version,))
                    applied = cur.fetchone()
                if applied:
                    if applied[0] != digest:
                        sys.exit('An applied migration checksum changed. It was not overwritten.')
                    print(f'Migration {version} already applied with matching checksum.')
                    continue
                if '--apply' not in sys.argv:
                    print(f'Migration {version} is pending; use --apply to apply it.')
                    continue
                cur.execute(sql)
                cur.execute('update nwdcms_private.schema_versions set migration_sha256=%s where version=%s', (digest,version))
                exists = True
                print(f'Migration {version} applied. Existing public tables preserved.')
except psycopg.Error as error:
    print(f'Database operation failed and was rolled back (SQLSTATE {error.sqlstate or "connection failure"}). No credentials printed.')
    sys.exit(1)
