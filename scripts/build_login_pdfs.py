"""Build private, complete account PDFs from successfully saved credentials only."""
import csv
import json
import re
import shutil
import subprocess
from datetime import datetime, timezone, timedelta
from collections import Counter
from pathlib import Path
from xml.sax.saxutils import escape

import fitz
from pypdf import PdfReader
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'output/pdf'
PREVIEW = ROOT / 'tmp/pdfs'
OUT.mkdir(parents=True, exist_ok=True)
PREVIEW.mkdir(parents=True, exist_ok=True)
rotation_path = ROOT/'private/credentials/readable-password-rotation.json'
rotation = json.loads(rotation_path.read_text(encoding='utf-8')) if rotation_path.is_file() else None
if not rotation or not rotation.get('complete') or not rotation.get('verified_at') or rotation.get('scheme')!='role-at-digits':
    raise SystemExit('Complete and verify the readable password issue before generating current login PDFs.')
ISSUED_DATE = datetime.fromisoformat(rotation['verified_at']).astimezone(timezone(timedelta(hours=5))).strftime('%d %B %Y').lstrip('0')
for name, filename in [('Segoe', 'segoeui.ttf'), ('SegoeBold', 'segoeuib.ttf'), ('Code', 'consola.ttf')]:
    pdfmetrics.registerFont(TTFont(name, str(Path('C:/Windows/Fonts') / filename)))
GREEN = colors.HexColor('#155d49')
INK = colors.HexColor('#172e29')
MUTED = colors.HexColor('#536b64')
PALE = colors.HexColor('#edf5f1')
LINE = colors.HexColor('#d5e3dc')
styles = {
    'title': ParagraphStyle('title', fontName='SegoeBold', fontSize=29, leading=36, textColor=INK, spaceAfter=18),
    'h1': ParagraphStyle('h1', fontName='SegoeBold', fontSize=18, leading=25, textColor=GREEN, spaceAfter=14),
    'h2': ParagraphStyle('h2', fontName='SegoeBold', fontSize=12, leading=18, textColor=INK, spaceBefore=12, spaceAfter=7, keepWithNext=True),
    'body': ParagraphStyle('body', fontName='Segoe', fontSize=10, leading=16, textColor=INK, spaceAfter=9),
    'small': ParagraphStyle('small', fontName='Segoe', fontSize=8, leading=12, textColor=MUTED),
    'cell': ParagraphStyle('cell', fontName='Segoe', fontSize=9, leading=12, textColor=INK),
    'head': ParagraphStyle('head', fontName='SegoeBold', fontSize=8, leading=11, textColor=colors.white),
    'code': ParagraphStyle('code', fontName='Code', fontSize=8, leading=12, textColor=INK),
    'password': ParagraphStyle('password', fontName='Code', fontSize=10, leading=14, textColor=INK),
}
def p(text, style='body'):
    return Paragraph(escape(str(text)).replace("\n", "<br/>"), styles[style])

def frame(canvas, doc):
    width, height = doc.pagesize
    canvas.setFillColor(GREEN)
    canvas.rect(0, height-8, width, 8, fill=1, stroke=0)
    canvas.setFont('SegoeBold', 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(36, height-28, 'NWD CONNECT  /  DISTRICT MANAGEMENT SYSTEM')
    canvas.setStrokeColor(LINE)
    canvas.line(36, 32, width-36, 32)
    canvas.setFont('Segoe', 8)
    canvas.drawString(36, 20, ISSUED_DATE+'  |  North Waziristan  |  '+doc.subject)
    canvas.drawRightString(width-36, 20, f'Page {doc.page}')

def table(rows, widths, header=True):
    content = [[p(value, 'head' if index == 0 and header else 'cell') for value in row] for index, row in enumerate(rows)]
    result = Table(content, colWidths=widths, repeatRows=1 if header else 0, hAlign='LEFT')
    result.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), GREEN if header else PALE),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, PALE]),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('LEFTPADDING', (0, 0), (-1, -1), 9), ('RIGHTPADDING', (0, 0), (-1, -1), 9),
        ('TOPPADDING', (0, 0), (-1, -1), 8), ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
        ('LINEBELOW', (0, 0), (-1, 0), 0.6, GREEN),
        ('LINEBELOW', (0, 1), (-1, -1), 0.35, LINE),
    ]))
    return result

manifest = json.loads((ROOT/'private/onboarding/institutions.json').read_text(encoding='utf-8'))
dc = json.loads((ROOT/'private/credentials/deputy-commissioner.json').read_text(encoding='utf-8'))
offices = json.loads((ROOT/'private/credentials/offices.json').read_text(encoding='utf-8'))
with (ROOT/'private/credentials/institution-logins.csv').open(encoding='utf-8', newline='') as stream:
    issued = list(csv.DictReader(stream))
credentials = {row['username']: row for row in issued}
expected = {row['username'] for row in manifest['rows']}
if len(issued)!=1280 or len(credentials)!=1280 or set(credentials)!=expected or any(row['active']!='true' for row in issued):
    raise SystemExit('The complete active credential export is not ready. No incomplete login PDF was created.')
all_passwords = [dc['password']] + [office['password'] for office in offices.values()] + [row['password'] for row in issued]
if len(set(all_passwords))!=1283 or any(not re.fullmatch(r'(?:Dc|Male|Female|Office|School|Hospital)@[1-9][0-9]{4}',password) for password in all_passwords):
    raise SystemExit('Credential uniqueness/completeness check failed. No passwords printed.')

verified_credentials = {row['username']:row['password'] for row in rotation['accounts']}
if verified_credentials != {dc['username']:dc['password'], **{office['username']:office['password'] for office in offices.values()}, **{row['username']:row['password'] for row in issued}}:
    raise SystemExit('Saved credentials differ from the verified issue. No PDF was generated.')

guide = [p('Your account.\nYour assigned workspace.', 'title'),
    p('SIGN-IN GUIDE  /  '+ISSUED_DATE.upper(), 'small'), Spacer(1, 16),
    p('Sign-in address', 'h2'), p('https://nwdconnect.vercel.app/login'),
    p('Open the public sign-in address above. Choose your account type, then enter your assigned username and password.'),
    p('How to sign in', 'h1')]
for text in [
    '1. Open the sign-in page and select Deputy Commissioner, Male Office, Female Office, School or Hospital.',
    '2. Enter the assigned username and the matching password. No email address is needed.',
    '3. Select Sign in to my workspace. The server opens only workspaces authorized for that account.',
    '4. Sign out after use, especially on a shared computer. Selecting another login tab does not switch accounts or permissions.'
]: guide.append(p(text))
guide += [p('Who can do what', 'h1'), table([
    ['Account', 'Scope and responsibility'],
    ['Deputy Commissioner', 'District administration. Creates administrative offices, creates their logins, assigns institutions and manages account access.'],
    ['Male / Female Administrative Office', 'Only explicitly assigned institutions. Can issue/reset institution logins and activate or deactivate those accounts. Cannot create another office or DC account.'],
    ['School', 'Its own school workspace only. No access to other schools, hospitals or office account management.'],
    ['Hospital / health facility', 'Its own health facility workspace only. No access to other institutions or office account management.'],
], [145, 378]), PageBreak(), p('Accounts and everyday administration', 'title')]
guide += [p('Verified setup', 'h2'), p('1 Deputy Commissioner account, 2 designated office accounts, 950 school accounts and 330 health-facility accounts. Each account has its own readable password: an account label, an @ sign and five digits. Type capital letters and punctuation exactly as printed. Passwords were checked against the real Supabase account before this issue.'),
    p('Office assignments', 'h2'), p('The initial DC allocation contains 717 male-office institutions (472 schools and 245 health facilities) and 560 female-office institutions (478 schools and 82 health facilities). These are stored as explicit database assignments. Three health facilities with unspecified classification remain under DC review; their own logins still work.'),
    p('Creating a new office or institution login', 'h2'), p('The DC opens Account management from the sidebar, creates an office, then chooses Create login in the office directory. To let an office manage a school or hospital, the DC chooses Assign office on that institution. Office users can then create institution logins inside their assigned directory. Newly issued passwords appear once: save them privately.'),
    p('Forgotten passwords and inactive accounts', 'h2'), p('Contact the supervising office or DC. An authorized administrator selects Reset password, gives a reason, reviews and confirms. The old password is replaced. Activate/Deactivate controls access without deleting source records. Update privately held credential documents after a reset.'),
    p('Old uploaded information stays available', 'h2'), p('Open Uploaded information for the original school, health and staff registers. Their enrollment and staffing totals are reference information. Daily attendance is saved separately and does not replace these records. The DC sees the whole district; offices see only their assigned institutions.'),
    p('Daily attendance: three simple steps', 'h2'), p('1. Open Names for attendance. Add actual staff names once. Add school students by class or section. Names from matched hospital staff registers are already available. Never invent names from an enrollment total.'), p('2. Open Mark attendance. Check the date. Select Staff or Students and the class. Choose Present, Absent, Late, Leave, Half day, On duty or Holiday for each person. Review and save the page. Move to the next page and repeat. Unmarked people are not counted as absent.'), p('3. When every person is marked, choose Send attendance. Check the day totals and confirm. Daily records keeps the complete day and also shows saved work before it is sent. Your supervising office and the DC can see it.'),
    p('Times, corrections and people who leave', 'h2'), p('Enter arrival and leaving times only if known. For an overnight shift, choose Leaving on the next day. After attendance is saved, changing it requires a reason. After it has been sent, institutional changes wait for office or DC approval. View Change requests for the decision and History for previous versions. If a person leaves, use Person has left and explain why: the person stays in today and earlier records, and leaves future lists from tomorrow.'),
    p('If sign-in fails', 'h2'), p('Check the username and password exactly. A tab is a guide, not a login shortcut. A disabled or unassigned account is denied even with the correct password. If the page looks out of date, reload it and try again. Contact your supervising office or district administrator if the problem continues.'),
    p('Sharing login details', 'h2'), p('Send each user only their own institution name, username, password and sign-in link. The administrator master directory contains every password and is a private administrative document, not a district-wide announcement.')]
guide_path = OUT/'NWD-Connect-Sign-In-Guide.pdf'
SimpleDocTemplate(str(guide_path), pagesize=A4, rightMargin=36, leftMargin=36, topMargin=48, bottomMargin=44, title='NWD Connect - Sign-in Guide', author='District Administration', subject='USER GUIDE').build(guide, onFirstPage=frame, onLaterPages=frame)

width, height = landscape(A4)
master = [p('Account login directory', 'title'), p('PRIVATE ADMINISTRATOR MASTER COPY', 'h1'),
    p('1,283 Supabase accounts | 950 schools | 330 health facilities | 2 offices | 1 Deputy Commissioner'),
    p('This directory contains current readable passwords verified against the existing Supabase accounts. It replaces earlier login PDFs. Each password is different and case-sensitive: an account label, an @ sign and five digits. Later account resets invalidate that row.'),
    p('Sign in at https://nwdconnect.vercel.app/login. Choose your account type, then enter your assigned username and password.'),
    p('All accounts use usernames, not email addresses. The login tab changes instructions only; the database determines each account scope.'), Spacer(1, 8),
    p('District and office credentials', 'h2')]
admin_rows = [['Account / scope', 'Username', 'Current password']]
admin_rows.append(['Deputy Commissioner / district administration', dc['username'], dc['password']])
for section in ['Male', 'Female']:
    office=offices[section]
    admin_rows.append([office['name']+' / explicitly assigned institutions',office['username'],office['password']])
admin_table=table(admin_rows,[310,140,width-72-450])
for row in range(1,len(admin_rows)):
    admin_table._cellvalues[row][2]=p(admin_rows[row][2],'password')
master += [admin_table, Spacer(1,16),p('Use the separate sign-in guide for role descriptions, account creation, resets, activation and troubleshooting. The institution lists below include all source-register institutions, including nonfunctional/closed records. Having a login does not claim that an institution is operational or has reported attendance.'),
    p('Office allocation: Male 717; Female 560. Three unspecified health facilities are DC-managed until explicitly assigned. Their institutional accounts are included below.'),PageBreak()]
for kind, label in [('school','Schools'),('hospital','Hospitals and health facilities')]:
    rows = sorted((row for row in manifest['rows'] if row['kind']==kind), key=lambda row:(row['name'].casefold(),row['username']))
    master += [p(f'{label} / {len(rows)} accounts','h1'), p('Every row is an individual institutional account. Share only the intended user\'s row.','small'),Spacer(1,10)]
    content = [[p(text,'head') for text in ['No.','Registered institution / code','Section / area','Username','Current password']]]
    for number, row in enumerate(rows,1):
        account=credentials[row['username']]
        name=row['name']+'\nCode: '+(row['code'] or 'Not stated')
        area=(row['section'] if row['section'] in ['Male','Female'] else 'Not recorded')+'\n'+(row['tehsil'] or row['sub_division'] or 'Area not stated')
        content.append([p(number,'cell'),p(name,'cell'),p(area,'cell'),p(row['username'],'code'),p(account['password'],'password')])
    directory=Table(content,colWidths=[30,240,105,125,width-72-500],repeatRows=1,hAlign='LEFT')
    directory.setStyle(TableStyle([
        ('BACKGROUND',(0,0),(-1,0),GREEN),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,PALE]),
        ('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),
        ('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6),('LINEBELOW',(0,1),(-1,-1),.3,LINE),
    ]))
    master.append(directory)
    if kind=='school':master.append(PageBreak())
master_path=OUT/'NWD-Connect-Private-All-Login-Details.pdf'
SimpleDocTemplate(str(master_path),pagesize=landscape(A4),rightMargin=36,leftMargin=36,topMargin=48,bottomMargin=44,title='NWD Connect - Private Account Directory',author='District Administration',subject='PRIVATE - CONTAINS PASSWORDS').build(master,onFirstPage=frame,onLaterPages=frame)
reader=PdfReader(str(master_path))
text='\n'.join(page.extract_text() or '' for page in reader.pages)
for username in list(expected)+[dc['username']]+[office['username'] for office in offices.values()]:
    if username not in text:raise SystemExit('A username is missing from the final PDF.')
for password in all_passwords:
    if password not in text:raise SystemExit('A saved credential is missing from the final PDF. No passwords printed.')
for account in rotation['accounts']:
    if not re.search(re.escape(account['username'])+r'\s+'+re.escape(account['password']),text):
        raise SystemExit('A username/password pairing differs from the verified issue. No credentials printed.')
for path in [guide_path, master_path]:
    doc=fitz.open(path)
    for page in doc:
        for block in page.get_text('dict')['blocks']:
            for line in block.get('lines',[]):
                for span in line.get('spans',[]):
                    x0,y0,x1,y1=span['bbox']
                    if x0<18 or y0<8 or x1>page.rect.width-18 or y1>page.rect.height-8:raise SystemExit('PDF content falls outside the printable page.')
    for old in PREVIEW.glob(path.stem+'-*.png'):
        old.unlink()
    if path==master_path:
        # Render a sanitized copy for visual review; actual credential PDFs remain private.
        for page in doc:
            for block in page.get_text('dict')['blocks']:
                for line in block.get('lines',[]):
                    for span in line.get('spans',[]):
                        if span['text'].strip() in set(all_passwords):
                            page.add_redact_annot(fitz.Rect(span['bbox']),text='Sample@00000',fontname='cour',fontsize=9,fill=(.93,.96,.94),text_color=(.1,.2,.16))
            page.apply_redactions()
        preview_pdf=PREVIEW/'redacted-login-layout.pdf'
        doc.save(preview_pdf)
        sanitized='\n'.join(page.get_text() for page in fitz.open(preview_pdf))
        if any(password in sanitized for password in all_passwords):
            raise SystemExit('A real password remains in the layout preview. Do not share it.')
    else:
        preview_pdf=path
    for index in sorted(set([0,min(1,len(doc)-1),len(doc)//2,len(doc)-1])):
        prefix=PREVIEW/f'{path.stem}-{index+1}'
        subprocess.run(['pdftoppm','-f',str(index+1),'-l',str(index+1),'-singlefile','-scale-to','1400','-png',str(preview_pdf),str(prefix)],check=True,capture_output=True)
    print(f'Created {path.name}: {len(doc)} pages; content and page bounds verified. No passwords printed.')
print('All 1283 usernames and unique saved passwords verified in the private PDF.')

for path in [guide_path, master_path]:
    shutil.copyfile(path, ROOT/'output'/path.name)
    if path.read_bytes()!=(ROOT/'output'/path.name).read_bytes():
        raise SystemExit('Root output and PDF output copies differ.')
print('Updated both output/ and output/pdf/ copies with the same verified issue.')
