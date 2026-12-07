"""python -m app.bootstrap init|seed|artifacts. Never drops an existing database."""
import sys,hashlib,json,os
from pathlib import Path
from datetime import timedelta
from .db import connect,one,insert
from .security import hasher,now

ROOT=Path(__file__).resolve().parents[1]


def migrate():
    names=['schema.sql','triggers.sql','functions.sql','procedures.sql']
    text='\n'.join((ROOT/'sql'/n).read_text(encoding='utf-8') for n in names)
    checksum=hashlib.sha256(text.encode()).hexdigest()
    with connect() as db:
        db.execute('SELECT pg_advisory_xact_lock(82734191)')
        db.execute('CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())')
        old=one(db,"SELECT checksum FROM schema_migrations WHERE version='001'")
        if old:
            if old['checksum']!=checksum: raise RuntimeError('Migration 001 changed: create a new database for this release or write an explicit upgrade migration')
        else:
            db.execute(text,prepare=False)
            db.execute("INSERT INTO schema_migrations(version,checksum) VALUES('001',%s)",(checksum,))
        addition=(ROOT/'sql'/'002_android.sql').read_text(encoding='utf-8')
        digest=hashlib.sha256(addition.encode()).hexdigest()
        installed=one(db,"SELECT checksum FROM schema_migrations WHERE version='002'")
        if installed and installed['checksum']!=digest: raise RuntimeError('Migration 002 checksum mismatch')
        if not installed:
            db.execute(addition,prepare=False)
            db.execute("INSERT INTO schema_migrations(version,checksum) VALUES('002',%s)",(digest,))
    print('Schema migrations applied')


USERS=[
 ('US-1','admin','Администратор системы','admin',None,None),
 ('US-2','egorov','Егоров А.А.','manager',None,None),
 ('US-3','gromov','Громов В.В.','manager',None,None),
 ('US-4','belov','Белов И.А.','engineer',None,None),
 ('US-5','zaytsev','Зайцев П.Н.','engineer',None,None),
 ('US-6','ivanov','Иванов И.И.','master','WS-1',None),
 ('US-7','petrov','Петров П.П.','master','WS-2',None),
 ('US-8','sidorov','Сидоров С.С.','master','WS-3',None),
 ('US-9','kuznetsov','Кузнецов А.Н.','brigade_member','WS-1','BR-1'),
 ('US-10','volkov','Волков В.Н.','brigade_member','WS-1','BR-1'),
 ('US-11','morozov','Морозов П.А.','brigade_member','WS-2','BR-2'),
 ('US-12','lebedev','Лебедев Н.В.','brigade_member','WS-3','BR-3'),
]


def seed():
    with connect() as db:
        db.execute('SELECT pg_advisory_xact_lock(82734192)')
        db.execute((ROOT/'sql'/'seed.sql').read_text(encoding='utf-8'),prepare=False)
        password=hasher.hash('toir2027')
        for uid,email,name,role,ws,br in USERS:
            if one(db,'SELECT id FROM users WHERE id=%s',(uid,)): continue
            insert(db,'users',{'id':uid,'email':email+'@toir-prof.ru','full_name':name,'password_hash':password,
                'role':role,'workshop_id':ws,'brigade_id':br,'position':{'admin':'Администратор','manager':'Руководитель ТОиР','engineer':'Инженер по ТОиР','master':'Мастер цеха','brigade_member':'Ремонтник'}[role]})
        for brigade,leader in [('BR-1','US-9'),('BR-2','US-11'),('BR-3','US-12')]:
            db.execute('UPDATE brigades SET leader_id=%s WHERE id=%s AND leader_id IS NULL',(leader,brigade))
        # Illustrative history relative to real server time, not mock's frozen date.
        t=now()
        for i,e,br in [(1,'EQ-002','BR-1'),(2,'EQ-006','BR-2'),(3,'EQ-013','BR-3')]:
            oid=f'DEMO-CLOSED-{i}'
            if one(db,'SELECT id FROM work_orders WHERE id=%s',(oid,)): continue
            insert(db,'work_orders',{'id':oid,'equipment_id':e,'created_by':'US-4','brigade_id':br,'type':'planned','priority':'medium',
                'description':'Демонстрационная история выполненного обслуживания','status':'closed','maintenance_type_id':'TO-1',
                'created_at':t-timedelta(days=6),'planned_start':t-timedelta(days=5),'planned_end':t-timedelta(days=5,hours=-4),
                'actual_start':t-timedelta(days=5),'actual_end':t-timedelta(days=5,hours=-3),'report':'Обслуживание выполнено, оборудование исправно'})
    print('Demo data ready: 15 equipment, 3 workshops, 3 brigades, 10 materials, 18 schedule entries, 12 users')
    print('Demo password: toir2027 (change before external deployment)')


def test_account():
    email=os.environ.get('TEST_ACCOUNT_EMAIL','test@toir-prof.ru').strip().lower()
    password=os.environ.get('TEST_ACCOUNT_PASSWORD','Test12345678!')
    if '@' not in email or len(password)<12: raise RuntimeError('Set TEST_ACCOUNT_EMAIL and TEST_ACCOUNT_PASSWORD (minimum 12 characters)')
    with connect() as db:
        for code,name in [('admin','Администратор'),('manager','Руководитель'),('engineer','Инженер'),('master','Мастер'),('brigade_member','Участник бригады')]:
            db.execute('INSERT INTO roles(code,name) VALUES(%s,%s) ON CONFLICT(code) DO NOTHING',(code,name))
        existing=one(db,'SELECT id FROM users WHERE email=%s',(email,))
        if existing:
            db.execute("UPDATE users SET full_name=%s,position=%s,password_hash=%s,role='admin',active=true WHERE id=%s",
                       ('Тестовый администратор','Тестовая учетная запись',hasher.hash(password),existing['id']))
            db.execute('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=%s AND revoked_at IS NULL',(existing['id'],))
        else:
            insert(db,'users',{'email':email,'full_name':'Тестовый администратор','position':'Тестовая учетная запись',
                               'password_hash':hasher.hash(password),'role':'admin'})
    login=ROOT.parent/'runtime'/'test-login.txt'
    login.parent.mkdir(exist_ok=True)
    login.write_text(f'Email={email}\nPassword={password}\n',encoding='utf-8')
    print(f'Test account ready: {email} (password from runtime/test-login.txt)')


def artifacts():
    from .main import app
    spec=app.openapi(); out=ROOT/'docs'; out.mkdir(exist_ok=True)
    (out/'openapi.json').write_text(json.dumps(spec,ensure_ascii=False,indent=2),encoding='utf-8')
    from .postman import generate
    generate(spec,ROOT)
    from openpyxl import Workbook
    examples=ROOT/'examples'; examples.mkdir(exist_ok=True)
    for kind,headers,row in [
      ('materials',['name','unit','quantity','minQuantity','price','storagePlace','code'],['Тестовый фильтр','шт',20,5,450,'Склад №1','DEMO-FILTER']),
      ('equipment',['name','model','workshopId','commissioningDate','startDate','inventoryNumber'],['Новый станок','Модель','WS-1','2020-01-01','2020-01-01','DEMO-EQ-100'])]:
        wb=Workbook(); ws=wb.active; ws.append(headers); ws.append(row)
        for col in ws.columns: ws.column_dimensions[col[0].column_letter].width=24
        wb.save(examples/(kind+'-import.xlsx'))
    print('OpenAPI, Postman and XLSX import templates generated')


def admin():
    email=os.environ.get('BOOTSTRAP_ADMIN_EMAIL','admin@toir-prof.ru').strip().lower()
    password=os.environ.get('BOOTSTRAP_ADMIN_PASSWORD','')
    if '@' not in email or len(password)<12 or password.startswith('REPLACE_'): raise RuntimeError('Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD (minimum 12 characters)')
    with connect() as db:
        for code,name in [('admin','Администратор'),('manager','Руководитель'),('engineer','Инженер'),('master','Мастер'),('brigade_member','Участник бригады')]:
            db.execute('INSERT INTO roles(code,name) VALUES(%s,%s) ON CONFLICT(code) DO NOTHING',(code,name))
        existing=one(db,'SELECT id,role FROM users WHERE email=%s',(email,))
        if existing:
            if existing['role']!='admin': raise RuntimeError('Bootstrap email belongs to a non-admin account')
            print('Administrator already exists; credentials unchanged'); return
        insert(db,'users',{'email':email,'full_name':'Администратор системы','password_hash':hasher.hash(password),'role':'admin'})
    print('Administrator created')


if __name__=='__main__':
    command=sys.argv[1] if len(sys.argv)>1 else 'init'
    if command=='init': migrate()
    elif command=='seed': seed()
    elif command=='artifacts': artifacts()
    elif command=='admin': admin()
    elif command=='test': test_account()
    else: raise SystemExit('Use init, admin, test, seed or artifacts')
