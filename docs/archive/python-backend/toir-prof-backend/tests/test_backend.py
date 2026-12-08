"""Integration tests use a dedicated PostgreSQL database; never point TEST_DATABASE_URL at real data."""
import io
import os
import secrets
from datetime import date,datetime,timedelta,timezone
from concurrent.futures import ThreadPoolExecutor
import pytest
import psycopg
from fastapi.testclient import TestClient
from openpyxl import Workbook,load_workbook

URL=os.environ.get('TEST_DATABASE_URL')
if not URL:
    pytest.skip('Set TEST_DATABASE_URL to an empty dedicated PostgreSQL database',allow_module_level=True)
if not URL.rsplit('/',1)[-1].startswith('toir_test'):
    raise RuntimeError('Test database name must start with toir_test; tests truncate its data')
os.environ['DATABASE_URL']=URL
os.environ.setdefault('JWT_SECRET','integration-test-secret-at-least-thirty-two-characters')
os.environ['RATE_LIMIT']='10000'; os.environ['LOGIN_RATE_LIMIT']='10000'

from app.main import app
from app.config import settings
from app.db import connect,one
from app.bootstrap import migrate,seed


@pytest.fixture(scope='session',autouse=True)
def schema(): migrate()


@pytest.fixture(autouse=True)
def fresh():
    with connect() as db:
        names=[x['tablename'] for x in db.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'schema_migrations'").fetchall()]
        from psycopg import sql
        db.execute(sql.SQL('TRUNCATE {} RESTART IDENTITY CASCADE').format(sql.SQL(',').join(map(sql.Identifier,names))))
    seed()
    settings.rate_limit=10000; settings.login_rate_limit=10000


@pytest.fixture
def client(): return TestClient(app,raise_server_exceptions=False)


def headers(client,email='admin'):
    response=client.post('/api/v1/auth/login',json={'email':email+'@toir-prof.ru','password':'toir2027'})
    assert response.status_code==200,response.text
    return {'Authorization':'Bearer '+response.json()['data']['accessToken']}


def create_order(client,h,equipment='EQ-001',offset=1,**extra):
    t=datetime.now(timezone.utc)+timedelta(days=offset)
    data={'equipmentId':equipment,'type':'emergency','priority':'high','description':'Требуется ремонт оборудования','reason':'Износ',
          'plannedStart':t.isoformat(),'plannedEnd':(t+timedelta(hours=2)).isoformat()}
    data.update(extra)
    response=client.post('/api/v1/work-orders',headers=h,json=data)
    assert response.status_code==201,response.text
    return response.json()['data']


def running_order(client,h,equipment='EQ-001',brigade='BR-1',offset=1):
    row=create_order(client,h,equipment,offset)
    for action,payload in [('assign',{'brigadeId':brigade}),('start',None)]:
        r=client.post('/api/v1/work-orders/'+row['id']+'/'+action,headers=h,json=payload)
        assert r.status_code==200,r.text
    return row


def test_login_contract_and_alias(client):
    h=headers(client)
    r=client.get('/api/auth/me',headers=h)
    assert r.status_code==200
    assert r.json()['data']['fullName']=='Администратор системы'
    assert 'passwordHash' not in r.text and 'password_hash' not in r.text


def test_login_blocked_and_wrong_password(client):
    with connect() as db: db.execute("UPDATE users SET active=false WHERE id='US-6'")
    assert client.post('/api/v1/auth/login',json={'email':'ivanov@toir-prof.ru','password':'toir2027'}).status_code==403
    assert client.post('/api/v1/auth/login',json={'email':'ivanov@toir-prof.ru','password':'incorrect'}).status_code==401


def test_missing_token_and_validation_envelope(client):
    r=client.get('/api/v1/equipment')
    assert r.status_code==401 and r.json()['data'] is None
    r=client.post('/api/v1/work-orders',headers=headers(client),json={'equipmentId':'EQ-001'})
    assert r.status_code==400 and r.json()['error_code']=='VALIDATION_ERROR'


def test_refresh_rotates_and_logout_revokes(client):
    body=client.post('/api/v1/auth/login',json={'email':'admin@toir-prof.ru','password':'toir2027'}).json()['data']
    r=client.post('/api/v1/auth/refresh',json={'refreshToken':body['refreshToken']})
    assert r.status_code==200,r.text
    assert client.post('/api/v1/auth/refresh',json={'refreshToken':body['refreshToken']}).status_code==401
    assert client.post('/api/v1/auth/refresh',json={'refreshToken':body['accessToken']}).status_code==401
    h={'Authorization':'Bearer '+r.json()['data']['accessToken']}
    assert client.post('/api/v1/auth/logout',headers=h).status_code==200
    assert client.get('/api/v1/auth/me',headers=h).status_code==401
    assert client.post('/api/v1/auth/logout').status_code==200


@pytest.mark.parametrize('person,expected',[('ivanov',5),('petrov',5),('sidorov',5),('admin',15)])
def test_equipment_scope(client,person,expected):
    h=headers(client,person); r=client.get('/api/v1/equipment',headers=h)
    assert r.status_code==200,r.text
    assert r.json()['data']['total']==expected
    assert 'pageSize' in r.json()['data']
    if person=='ivanov': assert client.get('/api/v1/equipment/EQ-006',headers=h).status_code==404


def test_brigade_cannot_read_other_orders_or_people(client):
    admin=headers(client); a=create_order(client,admin,'EQ-001'); b=create_order(client,admin,'EQ-006')
    client.post('/api/v1/work-orders/'+a['id']+'/assign',headers=admin,json={'brigadeId':'BR-1'})
    client.post('/api/v1/work-orders/'+b['id']+'/assign',headers=admin,json={'brigadeId':'BR-2'})
    h=headers(client,'kuznetsov')
    assert client.get('/api/v1/work-orders/'+b['id'],headers=h).status_code==404
    rows=client.get('/api/v1/work-orders',headers=h).json()['data']['items']
    assert all(x['brigadeId']=='BR-1' for x in rows)
    assert client.get('/api/v1/users',headers=h).status_code==403
    assert client.get('/api/v1/search?q=admin',headers=h).json()['data']['users']==[]


def test_manager_is_read_only(client):
    h=headers(client,'egorov')
    r=client.post('/api/v1/work-orders',headers=h,json={'equipmentId':'EQ-001','type':'current','priority':'low','description':'Проверка'})
    assert r.status_code==403


def test_lifecycle_materials_history_and_auto_schedule(client):
    h=headers(client,'ivanov'); w=running_order(client,h)
    r=client.post('/api/v1/work-orders/'+w['id']+'/cancel',headers=h,json={'reason':'Отмена'})
    assert r.status_code==409
    r=client.post('/api/v1/work-orders/'+w['id']+'/await-parts',headers=h,json={'reason':'Нужен ремень'})
    assert r.json()['data']['status']=='awaiting_parts'
    assert client.post('/api/v1/work-orders/'+w['id']+'/start',headers=h).status_code==200
    body={'report':'Ремень заменён','materials':[{'materialId':'M-004','quantity':1},{'materialId':'M-004','quantity':1}]}
    r=client.post('/api/v1/work-orders/'+w['id']+'/complete',headers=h,json=body)
    assert r.status_code==200,r.text
    assert r.json()['data']['status']=='completed'
    assert client.post('/api/v1/work-orders/'+w['id']+'/complete',headers=h,json=body).status_code==409
    detail=client.get('/api/v1/work-orders/'+w['id'],headers=h).json()['data']
    assert detail['materials'][0]['quantity']==2
    assert detail['materials'][0]['priceAtWriteOff']==1200
    assert len(detail['timeline'])>=5
    assert client.post('/api/v1/work-orders/'+w['id']+'/close',headers=h).status_code==200
    with connect() as db:
        assert one(db,"SELECT quantity FROM materials WHERE id='M-004'")['quantity']==8
        assert one(db,'SELECT status FROM equipment WHERE id=%s',('EQ-001',))['status']=='active'


def test_complete_atomic_rollback(client):
    h=headers(client); w=running_order(client,h)
    r=client.post('/api/v1/work-orders/'+w['id']+'/complete',headers=h,json={'report':'Ремонт','materials':[{'materialId':'M-001','quantity':2},{'materialId':'M-005','quantity':9999}]})
    assert r.status_code==409,r.text
    with connect() as db:
        assert one(db,"SELECT quantity FROM materials WHERE id='M-001'")['quantity']==200
        assert one(db,'SELECT status FROM work_orders WHERE id=%s',(w['id'],))['status']=='in_progress'
        assert one(db,'SELECT count(*) n FROM material_usages WHERE work_order_id=%s',(w['id'],))['n']==0


def test_engineer_cannot_write_off(client):
    admin=headers(client); w=running_order(client,admin); engineer=headers(client,'belov')
    assert client.post('/api/v1/work-orders/'+w['id']+'/materials',headers=engineer,json={'materialId':'M-001','quantity':1}).status_code==403


def test_idempotent_create_and_complete(client):
    h=headers(client); h['Idempotency-Key']='create-once'
    payload={'equipmentId':'EQ-001','type':'current','priority':'low','description':'Проверка'}
    a=client.post('/api/v1/work-orders',headers=h,json=payload); b=client.post('/api/v1/work-orders',headers=h,json=payload)
    assert a.status_code==b.status_code==201,(a.text,b.text)
    assert a.json()['data']['id']==b.json()['data']['id']
    payload['description']='Другое'
    assert client.post('/api/v1/work-orders',headers=h,json=payload).status_code==409
    h.pop('Idempotency-Key'); w=running_order(client,h,equipment='EQ-002',offset=3)
    h['Idempotency-Key']='complete-once'; body={'report':'Готово','materials':[{'materialId':'M-001','quantity':5}]}
    a=client.post('/api/v1/work-orders/'+w['id']+'/complete',headers=h,json=body)
    b=client.post('/api/v1/work-orders/'+w['id']+'/complete',headers=h,json=body)
    assert a.status_code==b.status_code==200,(a.text,b.text)
    with connect() as db: assert one(db,"SELECT quantity FROM materials WHERE id='M-001'")['quantity']==195


def test_brigade_overlap_and_cross_workshop(client):
    h=headers(client); a=create_order(client,h); b=create_order(client,h,'EQ-002'); c=create_order(client,h,'EQ-006')
    assert client.post('/api/v1/work-orders/'+a['id']+'/assign',headers=h,json={'brigadeId':'BR-1'}).status_code==200
    assert client.post('/api/v1/work-orders/'+b['id']+'/assign',headers=h,json={'brigadeId':'BR-1'}).status_code==409
    assert client.post('/api/v1/work-orders/'+c['id']+'/assign',headers=h,json={'brigadeId':'BR-1'}).status_code==409


def test_concurrent_stock_cannot_go_negative(client):
    h=headers(client); a=running_order(client,h,'EQ-001','BR-1',1); b=running_order(client,h,'EQ-006','BR-2',2)
    with connect() as db: db.execute("UPDATE materials SET quantity=1 WHERE id='M-005'")
    def finish(w):
        with TestClient(app,raise_server_exceptions=False) as other:
            return other.post('/api/v1/work-orders/'+w['id']+'/complete',headers=h,json={'report':'Готово','materials':[{'materialId':'M-005','quantity':1}]}).status_code
    with ThreadPoolExecutor(2) as pool: results=list(pool.map(finish,[a,b]))
    assert sorted(results)==[200,409],results
    with connect() as db: assert one(db,"SELECT quantity FROM materials WHERE id='M-005'")['quantity']==0


def test_schedule_scope_conversion_and_next_date(client):
    h=headers(client,'ivanov')
    assert client.post('/api/v1/maintenance-schedule/SCH-003/create-request',headers=h).status_code==404
    r=client.post('/api/v1/maintenance-schedule/SCH-005/create-request',headers=h)
    assert r.status_code==201,r.text
    w=r.json()['data']; assert w['status']=='assigned'
    assert client.post('/api/v1/maintenance-schedule/SCH-005/create-request',headers=h).status_code==409
    assert client.post('/api/v1/work-orders/'+w['id']+'/start',headers=h).status_code==200
    assert client.post('/api/v1/work-orders/'+w['id']+'/complete',headers=h,json={'report':'ТО выполнено'}).status_code==200
    assert client.post('/api/v1/work-orders/'+w['id']+'/close',headers=h).status_code==200
    with connect() as db:
        assert one(db,"SELECT status FROM schedules WHERE id='SCH-005'")['status']=='completed'
        assert one(db,"SELECT next_maintenance_date('EQ-001','TO-1') d")['d']>=datetime.now(timezone.utc).date()+timedelta(days=29)


@pytest.mark.parametrize('kind',['pdf','csv','xlsx'])
def test_real_exports_and_expiry(client,kind):
    h=headers(client)
    r=client.post('/api/v1/export/report',headers=h,json={'type':'requests','format':kind})
    assert r.status_code==201,r.text
    link=r.json()['data']; download=client.get(link['url'])
    assert download.status_code==200 and len(download.content)==link['size']
    assert 'attachment' in download.headers['content-disposition']
    if kind=='pdf': assert download.content.startswith(b'%PDF-')
    if kind=='csv': assert download.content.startswith(b'\xef\xbb\xbf')
    if kind=='xlsx': assert load_workbook(io.BytesIO(download.content)).active.max_row>=2
    with connect() as db: db.execute("UPDATE export_files SET expires_at=now()-interval '1 second'")
    assert client.get(link['url']).status_code==404


def test_export_csv_localized_headers_and_values(client):
    h=headers(client)
    r=client.post('/api/v1/export/report',headers=h,json={'type':'requests','format':'csv'})
    assert r.status_code==201,r.text
    text=client.get(r.json()['data']['url']).content.decode('utf-8-sig')
    header=text.splitlines()[0].split(';')
    assert header[0]=='Номер' and 'Статус' in header and 'Код оборудования' in header
    assert not {'number','equipmentId','status'}&set(header)
    assert 'Закрыта' in text and ';closed;' not in text


def test_atomic_import_and_errors(client):
    h=headers(client)
    wb=Workbook(); ws=wb.active; ws.append(['name','unit','quantity','minQuantity','price','code'])
    ws.append(['Фильтр новый','шт',3,5,20,'NEW-MAT']); ws.append(['Сломанная строка','шт',-1,5,20,'BAD-MAT'])
    stream=io.BytesIO(); wb.save(stream)
    r=client.post('/api/v1/import/materials',headers=h,files={'file':('materials.xlsx',stream.getvalue(),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')})
    assert r.status_code==400,r.text
    assert r.json()['details'][0]['row']==3
    with connect() as db: assert one(db,"SELECT count(*) n FROM materials WHERE code='NEW-MAT'")['n']==0
    content='name;unit;quantity;minQuantity;price;code\nФильтр новый;шт;3;5;20;NEW-MAT\n'
    r=client.post('/api/v1/import/materials',headers=h,files={'file':('m.csv',content.encode('utf-8'),'text/csv')})
    assert r.status_code==200,r.text
    assert r.json()['data']['imported']==1


@pytest.mark.parametrize('path',['dashboard','dashboard/violations','analytics/dashboard','analytics/requests-by-status','analytics/requests-slices','analytics/downtime','analytics/downtime/EQ-002','analytics/materials','analytics/schedule-completion','analytics/brigades','maintenance-schedule/upcoming','maintenance-schedule/overdue','brigades','workshops','notifications','audit'])
def test_contract_read_endpoints(client,path):
    r=client.get('/api/v1/'+path,headers=headers(client))
    assert r.status_code==200,r.text
    assert r.json()['success'] is True


def test_requests_slices_contract_labels_and_zero_categories(client):
    h=headers(client)
    future=datetime.now(timezone.utc).date()+timedelta(days=400)
    query=f'from={future}&to={future+timedelta(days=30)}'
    data=client.get('/api/v1/analytics/requests-slices?group=type&'+query,headers=h).json()['data']
    assert [x['label'] for x in data]==['Плановая','Аварийная','Текущая']
    assert all(x['value']==0 for x in data)
    data=client.get('/api/v1/analytics/requests-slices?group=priority&'+query,headers=h).json()['data']
    assert [x['label'] for x in data]==['Низкий','Средний','Высокий','Критический']
    assert all(x['value']==0 for x in data)


def test_downtime_dynamics_capped_at_120_days(client):
    r=client.get('/api/v1/analytics/downtime?from=2026-01-01&to=2026-06-30',headers=headers(client))
    assert r.status_code==200,r.text
    points=r.json()['data']['dynamics']
    assert len(points)==120
    expected=[str(date(2026,1,1)+timedelta(days=i)) for i in range(120)]
    assert [x['date'] for x in points]==expected


def test_notifications_private_and_reminders_deduplicated(client):
    from app.reminders import tick
    with connect() as db: db.execute("UPDATE materials SET quantity=1 WHERE id='M-004'")
    tick(); tick(); h=headers(client,'ivanov')
    rows=client.get('/api/v1/notifications',headers=h).json()['data']
    assert len([x for x in rows if x['type']=='material' and 'Ремень' in x['body']])==1
    if rows:
        other=headers(client,'petrov')
        assert client.post('/api/v1/notifications/'+rows[0]['id']+'/read',headers=other).status_code==404


def test_rate_limit(client):
    h=headers(client); settings.rate_limit=1
    r=client.get('/api/v1/equipment',headers=h); assert r.status_code==200
    r=client.get('/api/v1/equipment',headers=h); assert r.status_code==429
    assert int(r.headers['Retry-After'])>0


def test_db_guards_functions_and_procedure():
    with connect() as db:
        with pytest.raises(psycopg.errors.CheckViolation):
            with db.transaction(): db.execute("UPDATE equipment SET started_on=CURRENT_DATE+1 WHERE id='EQ-001'")
        db.execute("UPDATE equipment SET status='decommissioned' WHERE id='EQ-004'")
        with pytest.raises(psycopg.errors.CheckViolation):
            with db.transaction(): db.execute("UPDATE equipment SET status='active' WHERE id='EQ-004'")
        assert one(db,"SELECT equipment_downtime_hours('EQ-002',now()-interval '30 days',now()) n")['n']==3
        result=one(db,"CALL workshop_report('WS-1',now()-interval '30 days',now(),NULL)")['result']
        assert result['equipment_count']==5 and result['downtime_hours']==3
        w=one(db,"SELECT * FROM work_orders WHERE id='DEMO-CLOSED-1'")
        with pytest.raises(psycopg.errors.CheckViolation):
            with db.transaction(): db.execute("UPDATE work_orders SET actual_end=actual_start-interval '1 second' WHERE id=%s",(w['id'],))


def test_low_stock_is_allowed_and_historical_price(client):
    h=headers(client); w=running_order(client,h)
    with connect() as db: db.execute("UPDATE materials SET quantity=2,min_quantity=5 WHERE id='M-004'")
    r=client.post('/api/v1/work-orders/'+w['id']+'/complete',headers=h,json={'report':'Готово','materials':[{'materialId':'M-004','quantity':1}]})
    assert r.status_code==200,r.text
    with connect() as db:
        db.execute("UPDATE materials SET price=9999 WHERE id='M-004'")
        assert one(db,'SELECT unit_price FROM material_usages WHERE work_order_id=%s',(w['id'],))['unit_price']==1200


def test_openapi_and_integration_stub(client):
    spec=client.get('/openapi.json').json()
    assert '/api/v1/maintenance-schedule/{item_id}/create-request' in spec['paths']
    assert '/api/v1/maintenance-schedule/{item_id}' in spec['paths']
    assert '/api/v1/maintenance-types/{item_id}' in spec['paths']
    assert spec['components']['schemas']['Equipment']['properties']['status']
    h=headers(client,'belov')
    r=client.post('/api/v1/integrations/1c/sync',headers=h)
    assert r.status_code==200 and r.json()['data']['status']=='stub'


def test_catalog_mutations_and_duplicates(client):
    h=headers(client)
    payload={'name':'Новый станок','model':'Н-1','workshopId':'WS-1','commissioningDate':'2020-01-01','inventoryNumber':'NEW-EQ'}
    r=client.post('/api/v1/equipment',headers=h,json=payload)
    assert r.status_code==201,r.text
    eid=r.json()['data']['id']
    assert client.post('/api/v1/equipment',headers=h,json=payload).status_code==409
    assert client.put('/api/v1/equipment/'+eid,headers=h,json={'manufacturer':'Завод'}).status_code==200
    assert client.delete('/api/v1/equipment/'+eid,headers=h).status_code==200
    assert client.get('/api/v1/equipment/'+eid,headers=h).status_code==404
    payload={'name':'Осмотр по факту','periodicityDays':0,'durationHours':2}
    r=client.post('/api/v1/maintenance-types',headers=h,json=payload)
    assert r.status_code==201,r.text
    mid=r.json()['data']['id']
    assert client.get('/api/v1/maintenance-types/'+mid,headers=h).json()['data']['name']=='Осмотр по факту'
    assert client.get('/api/v1/maintenance-types/TO-1',headers=h).json()['data']['code']=='TO-1'
    assert client.get('/api/v1/maintenance-types/UNKNOWN',headers=h).status_code==404
    assert client.get('/api/v1/maintenance-schedule/SCH-003',headers=h).json()['data']['id']=='SCH-003'
    assert client.get('/api/v1/maintenance-schedule/UNKNOWN',headers=h).status_code==404
    assert client.put('/api/v1/maintenance-types/'+mid,headers=h,json={'durationHours':3}).json()['data']['durationHours']==3
    assert client.delete('/api/v1/maintenance-types/'+mid,headers=h).json()['data']['isActive'] is False
    assert client.delete('/api/v1/maintenance-types/TO-1',headers=h).status_code==409
    r=client.post('/api/v1/materials',headers=h,json={'name':'Фильтр новый','unit':'шт','quantity':3,'minQuantity':5,'price':20})
    assert r.status_code==201,r.text
    mat=r.json()['data']['id']
    assert client.put('/api/v1/materials/'+mat,headers=h,json={'price':25}).json()['data']['price']==25


def test_users_creation_blocking_and_role_validation(client):
    h=headers(client)
    assert client.put('/api/v1/users/US-1',headers=h,json={'isActive':False}).status_code==409
    r=client.post('/api/v1/users',headers=h,json={'email':'new@toir-prof.ru','password':'classroom2027','fullName':'Новый инженер','role':'engineer'})
    assert r.status_code==201,r.text
    uid=r.json()['data']['id']
    assert client.put('/api/v1/users/'+uid,headers=h,json={'isActive':False}).status_code==200
    assert client.post('/api/v1/auth/login',json={'email':'new@toir-prof.ru','password':'classroom2027'}).status_code==403
    assert client.put('/api/v1/users/'+uid,headers=h,json={'role':'master'}).status_code==400


def test_sort_suffix_csv_filters_and_dates(client):
    h=headers(client); a=create_order(client,h,priority='critical'); create_order(client,h,'EQ-002',priority='low')
    r=client.get('/api/v1/work-orders?sort=priority_desc&status=created,assigned&pageSize=200',headers=h)
    assert r.status_code==200,r.text
    assert r.json()['data']['items'][0]['id']==a['id']
    assert client.get('/api/v1/equipment?status=repair,idle&workshopIds=WS-1,WS-2',headers=h).json()['data']['total']==2
    assert client.get('/api/v1/analytics/materials?from=2027-02-30',headers=h).status_code==400
    assert client.get('/api/v1/work-orders?pageSize=201',headers=h).status_code==400


def test_error_cors_and_preflight(client):
    h=headers(client); h['Origin']='http://localhost:5173'; settings.rate_limit=1
    client.get('/api/v1/equipment',headers=h)
    r=client.get('/api/v1/equipment',headers=h)
    assert r.status_code==429 and r.headers['access-control-allow-origin']=='http://localhost:5173'
    r=client.options('/api/v1/work-orders',headers={'Origin':'http://localhost:5173','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type,idempotency-key'})
    assert r.status_code==200


def test_unknown_material_rolls_back_completion(client):
    h=headers(client); w=running_order(client,h)
    r=client.post('/api/v1/work-orders/'+w['id']+'/complete',headers=h,json={'report':'Готово','materials':[{'materialId':'UNKNOWN','quantity':1}]})
    assert r.status_code in (400,409)
    assert client.get('/api/v1/work-orders/'+w['id'],headers=h).json()['data']['workOrder']['status']=='in_progress'


def test_sql_cancellation_guard_and_audit_redaction(client):
    h=headers(client); w=running_order(client,h)
    with connect() as db:
        with pytest.raises(psycopg.errors.CheckViolation):
            with db.transaction(): db.execute("UPDATE work_orders SET status='cancelled' WHERE id=%s",(w['id'],))
        audit=one(db,"SELECT new_data FROM audit_log WHERE entity='users' LIMIT 1")['new_data']
        assert 'password_hash' not in audit


def test_export_scope_and_workshop_procedure(client):
    h=headers(client,'ivanov')
    assert client.post('/api/v1/export/report',headers=h,json={'type':'workshop','format':'csv','workshopId':'WS-2'}).status_code==403
    r=client.post('/api/v1/export/report',headers=h,json={'type':'workshop','format':'csv','workshopId':'WS-1'})
    assert r.status_code==201,r.text
    assert client.get(r.json()['data']['url']).status_code==200
