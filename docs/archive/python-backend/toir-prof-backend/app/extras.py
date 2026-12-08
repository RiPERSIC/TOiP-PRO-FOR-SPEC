from fastapi import APIRouter,Request,Query
from . import contract_models as c
from .security import DB,USER,require,hasher,equipment_scope,order_scope
from .db import one,many,insert,update
from .errors import fail,ok
from .wire import wire
from .public import searched,truth

router=APIRouter(tags=['People, notifications and audit'])


@router.get('/workshops')
def workshops(user=USER,db=DB):
    where='TRUE'; args=[]
    if user['role']=='master': where='id=%s'; args=[user['workshop_id']]
    if user['role']=='brigade_member': where='id=(SELECT workshop_id FROM brigades WHERE id=%s)'; args=[user['brigade_id']]
    return ok([{'id':x['id'],'shortName':x['code'],'name':x['name']} for x in many(db,'SELECT * FROM workshops WHERE '+where+' ORDER BY id',args)])


@router.get('/brigades')
def brigades(user=USER,db=DB):
    where='TRUE'; args=[]
    if user['role']=='master': where='(b.workshop_id=%s OR b.workshop_id IS NULL)'; args=[user['workshop_id']]
    if user['role']=='brigade_member': where='b.id=%s'; args=[user['brigade_id']]
    rows=many(db,'SELECT b.*,ws.name workshop_name FROM brigades b LEFT JOIN workshops ws ON ws.id=b.workshop_id WHERE '+where+' ORDER BY b.id',args)
    scope,scargs=order_scope(user)
    counts={x['brigade_id']:x['n'] for x in many(db,f"SELECT w.brigade_id,count(*) n FROM work_orders w WHERE w.status IN ('created','assigned','in_progress','awaiting_parts') AND {scope} GROUP BY w.brigade_id",scargs)}
    result=[]
    for row in rows:
        members=many(db,'SELECT '+('*' if user['role']=='admin' else 'id,full_name,position,active,role,brigade_id')+' FROM users WHERE brigade_id=%s ORDER BY id',(row['id'],))
        value=wire(row); value['members']=[wire(x,'user') for x in members]; value['memberIds']=[x['id'] for x in members]
        value['activeOrders']=counts.get(row['id'],0); value['loadPct']=min(100,value['activeOrders']*20)
        result.append(value)
    return ok(result)


@router.get('/users')
def users(request:Request,user=USER,db=DB):
    require(user,'admin'); where='TRUE'; args=[]; q=searched(request)
    if q: where+=' AND (full_name ILIKE %s OR email ILIKE %s OR position ILIKE %s)'; args += [f'%{q}%']*3
    if request.query_params.get('role'): where+=' AND role=%s'; args.append(request.query_params['role'])
    return ok([wire(x,'user') for x in many(db,'SELECT * FROM users WHERE '+where+' ORDER BY id',args)])


def user_data(body):
    return {'email':str(body.email).lower(),'password_hash':hasher.hash(body.password),'full_name':body.fullName,'position':body.position,
            'phone':body.phone,'role':body.role,'workshop_id':body.workshopId,'brigade_id':body.brigadeId,'active':body.isActive}


@router.post('/users',status_code=201)
def user_create(body:c.UserInput,user=USER,db=DB):
    require(user,'admin')
    return ok(wire(insert(db,'users',user_data(body)),'user'))


@router.put('/users/{item_id}')
def user_update(item_id:str,body:c.UserPatch,user=USER,db=DB):
    require(user,'admin'); data=body.model_dump(exclude_unset=True)
    if not data: fail(400,'Нет полей для изменения')
    if item_id==user['id'] and (data.get('isActive') is False or ('role' in data and data['role']!='admin')): fail(409,'Нельзя заблокировать или понизить себя')
    mapping={'fullName':'full_name','position':'position','phone':'phone','role':'role','workshopId':'workshop_id','brigadeId':'brigade_id','isActive':'active'}
    native={mapping[k]:v for k,v in data.items() if k in mapping}
    if 'password' in data:
        if not data['password'] or len(data['password'])<8: fail(400,'Пароль: минимум 8 символов')
        native['password_hash']=hasher.hash(data['password'])
    row=update(db,'users',item_id,native)
    if not row: fail(404,'Пользователь не найден')
    if data.get('isActive') is False or 'password' in data:
        db.execute('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=%s',(item_id,))
    return ok(wire(row,'user'))


@router.get('/search')
def search(q:str=Query(default='',max_length=200),user=USER,db=DB):
    if not q.strip(): return ok({'workOrders':[],'equipment':[],'users':[]})
    value=f'%{q.strip()}%'; escope,eargs=equipment_scope(user); wscope,wargs=order_scope(user)
    equipment=many(db,f'SELECT e.* FROM equipment e WHERE e.deleted_at IS NULL AND {escope} AND (e.name ILIKE %s OR e.model ILIKE %s OR e.inventory_number ILIKE %s) ORDER BY e.id LIMIT 5',[*eargs,value,value,value])
    orders=many(db,f'SELECT w.*,e.workshop_id FROM work_orders w JOIN equipment e ON e.id=w.equipment_id WHERE {wscope} AND (w.number ILIKE %s OR w.description ILIKE %s OR e.name ILIKE %s OR e.model ILIKE %s) ORDER BY w.created_at DESC,w.id LIMIT 5',[*wargs,value,value,value,value])
    users=many(db,'SELECT * FROM users WHERE full_name ILIKE %s OR email ILIKE %s OR position ILIKE %s ORDER BY id LIMIT 5',(value,value,value)) if user['role']=='admin' else []
    return ok({'workOrders':[wire(x,'order') for x in orders],'equipment':[wire(x,'equipment') for x in equipment],'users':[wire(x,'user') for x in users]})


def notification_wire(row):
    prefix={'work_order':'/work-orders/','equipment':'/equipment/','material':'/materials/','schedule':'/maintenance-schedule/'}
    return {'id':row['id'],'type':row['kind'],'title':row['title'],'body':row['message'],
            'link':prefix.get(row['kind'],'/')+(row['entity_id'] or ''),'isRead':row['read_at'] is not None,
            'createdAt':row['created_at'],'severity':row['severity']}


@router.get('/notifications')
def notifications(unread:bool=False,user=USER,db=DB):
    rows=many(db,'SELECT * FROM notifications WHERE user_id=%s'+(' AND read_at IS NULL' if unread else '')+' ORDER BY created_at DESC,id LIMIT 1000',(user['id'],))
    return ok([notification_wire(x) for x in rows])


@router.post('/notifications/read-all')
def notifications_read(user=USER,db=DB):
    result=db.execute('UPDATE notifications SET read_at=now() WHERE user_id=%s AND read_at IS NULL',(user['id'],))
    return ok({'updated':result.rowcount})


@router.post('/notifications/{item_id}/read')
def notification_read(item_id:str,user=USER,db=DB):
    row=db.execute('UPDATE notifications SET read_at=coalesce(read_at,now()) WHERE id=%s AND user_id=%s RETURNING *',(item_id,user['id'])).fetchone()
    if not row: fail(404,'Уведомление не найдено')
    return ok(notification_wire(row))


@router.get('/audit')
def audit(entity:str|None=None,entityId:str|None=None,page:int=Query(default=1,ge=1),pageSize:int=Query(default=25,ge=1,le=200),user=USER,db=DB):
    require(user,'admin','manager'); where='TRUE'; args=[]
    if entity: where+=' AND entity=%s'; args.append(entity)
    if entityId: where+=' AND entity_id=%s'; args.append(entityId)
    total=one(db,'SELECT count(*) n FROM audit_log WHERE '+where,args)['n']
    rows=many(db,'SELECT * FROM audit_log WHERE '+where+' ORDER BY id DESC LIMIT %s OFFSET %s',[*args,pageSize,(page-1)*pageSize])
    return ok({'items':[wire(x) for x in rows],'total':total,'page':page,'pageSize':pageSize})


@router.post('/integrations/1c/sync')
def integration(user=USER,db=DB):
    require(user,'admin','engineer')
    result={'status':'stub','system':'1С:Управление производством','sent':0,'received':0,'message':'Учебная заглушка; внешнее соединение не выполняется'}
    insert(db,'integration_log',{'actor_id':user['id'],'system':'1c','result':result})
    return ok(result)
