"""Mobile contract checks against the dedicated PostgreSQL test database."""
from test_backend import schema, fresh, client, headers, create_order
from app.db import connect
from PIL import Image
import io
import pytest
from datetime import datetime,timedelta,timezone

image_buffer=io.BytesIO()
Image.new('RGB',(2,2),'white').save(image_buffer,format='JPEG')
JPEG=image_buffer.getvalue()


def assigned(client):
    admin=headers(client)
    row=create_order(client,admin)
    result=client.post(f"/api/v1/work-orders/{row['id']}/assign",headers=admin,json={'brigadeId':'BR-1'})
    assert result.status_code==200,result.text
    return row,admin


def test_leader_permissions_start_and_complete_idempotency(client):
    row,admin=assigned(client); url='/api/v1/work-orders/'+row['id']
    member=headers(client,'volkov'); leader=headers(client,'kuznetsov')
    assert client.post(url+'/start',headers=member).status_code==403
    start_headers=dict(leader,**{'Idempotency-Key':'mobile-start'})
    first=client.post(url+'/start',headers=start_headers)
    assert first.status_code==200,first.text
    assert client.post(url+'/start',headers=start_headers).json()==first.json()
    assert client.post(url+'/complete',headers=member,json={'report':'Готово'}).status_code==403
    done_headers=dict(leader,**{'Idempotency-Key':'mobile-complete'})
    first=client.post(url+'/complete',headers=done_headers,json={'report':'Готово'})
    assert first.status_code==200,first.text
    assert client.post(url+'/complete',headers=done_headers,json={'report':'Готово'}).json()==first.json()
    assert client.post(url+'/complete',headers=done_headers,json={'report':'Другой отчёт'}).status_code==409


def test_offline_start_and_completion_keep_actual_times(client):
    row,admin=assigned(client); url='/api/v1/work-orders/'+row['id']; leader=headers(client,'kuznetsov')
    start=datetime.now(timezone.utc)-timedelta(hours=2)
    end=start+timedelta(minutes=30)
    with connect() as db:
        db.execute('UPDATE work_orders SET created_at=%s WHERE id=%s',(start-timedelta(hours=1),row['id']))
    result=client.post(url+'/start',headers=leader,json={'actualStart':start.isoformat()})
    assert result.status_code==200,result.text
    result=client.post(url+'/complete',headers=leader,json={'actualEnd':end.isoformat(),'report':'Офлайн-ремонт'})
    assert result.status_code==200,result.text
    assert datetime.fromisoformat(result.json()['data']['actualStart'].replace('Z','+00:00'))==start
    assert datetime.fromisoformat(result.json()['data']['actualEnd'].replace('Z','+00:00'))==end


def test_photo_access_binary_persistence_and_safe_retry(client):
    row,admin=assigned(client); url='/api/v1/work-orders/'+row['id']
    member=headers(client,'volkov'); leader=headers(client,'kuznetsov'); outsider=headers(client,'morozov')
    fields={'kind':'before','operationId':'camera-op-1'}
    payload={'file':('defect.jpg',JPEG,'image/jpeg')}
    assert client.post(url+'/photos',headers=member,data=fields,files=payload).status_code==403
    created=client.post(url+'/photos',headers=leader,data=fields,files=payload)
    assert created.status_code==201,created.text
    photo=created.json()['data']
    assert client.post(url+'/photos',headers=leader,data=fields,files=payload).json()['data']['id']==photo['id']
    assert len(client.get(url+'/photos',headers=member).json()['data'])==1
    fetched=client.get(photo['url'],headers=member)
    assert fetched.status_code==200 and fetched.content==JPEG
    assert client.get(photo['url'],headers=outsider).status_code==404
    assert client.get(photo['url']).status_code==401
    assert client.post(url+'/photos',headers=leader,data=fields,files={'file':('other.jpg',JPEG+b'2','image/jpeg')}).status_code==409
    assert client.post(url+'/photos',headers=leader,data={'kind':'after'},files=payload).status_code==409
    assert client.post(url+'/photos',headers=leader,data={'kind':'before'},files={'file':('bad.svg',b'<svg/>','image/svg+xml')}).status_code==400


def test_equipment_documents_and_leader_assignment(client):
    row,admin=assigned(client); member=headers(client,'volkov')
    result=client.post('/api/v1/equipment/EQ-001/documents',headers=admin,json={'title':'Регламент','body':'Утверждённый порядок работ'})
    assert result.status_code==201,result.text
    docs=client.get('/api/v1/equipment/EQ-001/documents',headers=member).json()['data']
    assert any(x['body']=='Утверждённый порядок работ' for x in docs)
    assert client.get('/api/v1/equipment/EQ-006/documents',headers=member).status_code==404
    assert client.put('/api/v1/brigades/BR-1/leader',headers=member,json={'leaderId':'US-10'}).status_code==403
    assert client.put('/api/v1/brigades/BR-1/leader',headers=admin,json={'leaderId':'US-11'}).status_code==400
    assert client.put('/api/v1/brigades/BR-1/leader',headers=admin,json={'leaderId':'US-10'}).status_code==200
    assert client.post('/api/v1/work-orders/'+row['id']+'/start',headers=member).status_code==200


def test_initial_catalog_creation_is_scoped(client):
    admin=headers(client); master=headers(client,'ivanov'); member=headers(client,'volkov')
    workshop=client.post('/api/v1/workshops',headers=admin,json={'code':'NEW','name':'Новый цех'})
    assert workshop.status_code==201,workshop.text
    assert client.post('/api/v1/workshops',headers=master,json={'code':'NO','name':'Чужой цех'}).status_code==403
    payload={'code':'NEW-B','name':'Новая бригада','specialization':'Ремонт','workshopId':workshop.json()['data']['id']}
    assert client.post('/api/v1/brigades',headers=admin,json=payload).status_code==201
    assert client.post('/api/v1/brigades',headers=master,json=dict(payload,code='NO-B')).status_code==403
    assert client.post('/api/v1/brigades',headers=member,json=dict(payload,code='NO-C')).status_code==403
    assert client.post('/api/v1/brigades',headers=master,json=dict(payload,code='OWN-B',workshopId='WS-1')).status_code==201


def test_bootstrap_admin_does_not_seed_catalogs_or_reset_password(monkeypatch):
    from app.bootstrap import admin
    from app.security import verify
    from psycopg import sql
    with connect() as db:
        names=[x['tablename'] for x in db.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'schema_migrations'").fetchall()]
        db.execute(sql.SQL('TRUNCATE {} RESTART IDENTITY CASCADE').format(sql.SQL(',').join(map(sql.Identifier,names))))
    monkeypatch.setenv('BOOTSTRAP_ADMIN_EMAIL','setup-admin@toir-prof.ru')
    monkeypatch.setenv('BOOTSTRAP_ADMIN_PASSWORD','bootstrap-test-password-only')
    admin()
    monkeypatch.setenv('BOOTSTRAP_ADMIN_PASSWORD','different-test-password-only')
    admin()
    with connect() as db:
        assert db.execute('SELECT count(*) n FROM equipment').fetchone()['n']==0
        assert db.execute('SELECT count(*) n FROM work_orders').fetchone()['n']==0
        users=db.execute('SELECT * FROM users').fetchall()
        assert len(users)==1 and users[0]['role']=='admin'
        assert verify('bootstrap-test-password-only',users[0]['password_hash'])
    monkeypatch.setenv('BOOTSTRAP_ADMIN_PASSWORD','REPLACE_WITH_RANDOM_ADMIN_PASSWORD')
    with pytest.raises(RuntimeError): admin()
