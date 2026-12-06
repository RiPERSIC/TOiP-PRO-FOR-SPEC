"""python -m app.bootstrap init|seed|artifacts. Never drops an existing database."""
import sys,hashlib,json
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
            print('Schema already current'); return
        db.execute(text,prepare=False)
        db.execute("INSERT INTO schema_migrations(version,checksum) VALUES('001',%s)",(checksum,))
    print('Migration 001 applied')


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


if __name__=='__main__':
    command=sys.argv[1] if len(sys.argv)>1 else 'init'
    if command=='init': migrate()
    elif command=='seed': seed()
    elif command=='artifacts': artifacts()
    else: raise SystemExit('Use init, seed or artifacts')
