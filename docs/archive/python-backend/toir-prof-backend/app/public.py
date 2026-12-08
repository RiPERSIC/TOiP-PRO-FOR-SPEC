"""Compatibility routes for the team's camelCase contract. SQL services stay internal."""
from datetime import date,datetime,timedelta,timezone
from uuid import uuid4
from collections import defaultdict
from fastapi import APIRouter,Request,Query
from fastapi.encoders import jsonable_encoder
import jwt
from . import schemas as s, contract_models as c, orders as service, catalog
from .security import DB,USER,require,scoped_equipment,scoped_order,equipment_scope,order_scope,now,tokens,digest,verify,hasher,safe_user,decode
from .auth import DUMMY_HASH
from .db import one,many,insert,update
from .errors import ok,fail
from .wire import wire,token_wire
from .idempotency import idempotent

router=APIRouter()


def csv(value):
    return [v.strip() for v in (value or '').split(',') if v.strip()]


def paging(request):
    try:
        page=int(request.query_params.get('page','1')); size=int(request.query_params.get('pageSize','25'))
    except ValueError: fail(400,'page/pageSize должны быть целыми числами')
    if page<1 or not 1<=size<=200: fail(400,'page >= 1; pageSize от 1 до 200')
    return page,size


def list_result(db,base,args,select,page,size,ordering,entity):
    total=one(db,'SELECT count(*) n '+base,args)['n']
    rows=many(db,select+' '+base+' ORDER BY '+ordering+' LIMIT %s OFFSET %s',[*args,size,(page-1)*size])
    return {'items':[wire(x,entity) for x in rows],'total':total,'page':page,'pageSize':size}


def add_csv(where,args,field,value,allowed=None):
    values=csv(value)
    if values:
        if allowed and any(x not in allowed for x in values): fail(400,'Недопустимое значение фильтра')
        placeholders=','.join(['%s']*len(values))
        where+=f' AND {field} IN ({placeholders})'; args.extend(values)
    return where


def workshop_filter(request,where,args,column='e.workshop_id'):
    values=csv(request.query_params.get('workshopId'))+csv(request.query_params.get('workshopIds'))
    return add_csv(where,args,column,','.join(values))


def truth(value):
    if value is None: return None
    if value.lower() in ('true','1'): return True
    if value.lower() in ('false','0'): return False
    fail(400,'Ожидается true/false или 1/0')


def searched(request):
    value=request.query_params.get('search','')
    if len(value)>200: fail(400,'Поиск: максимум 200 символов')
    return value


def merge_checked(patch,old,model):
    data=patch.model_dump(exclude_unset=True)
    if not data: fail(400,'Нет полей для изменения')
    combined={k:old[k] for k in model.model_fields if k in old}
    combined.update(data)
    return model.model_validate(combined)


@router.post('/auth/login',tags=['Authentication'])
def login(body:s.Login,request:Request,db=DB):
    user=one(db,'SELECT * FROM users WHERE email=%s',(str(body.email).lower(),))
    valid=verify(body.password,user['password_hash'] if user else DUMMY_HASH)
    if not user or not valid: fail(401,'Неверный email или пароль')
    if not user['active']: fail(403,'Пользователь деактивирован')
    db.execute("INSERT INTO audit_log(actor_id,entity,entity_id,action,new_data,ip) VALUES(%s,'users',%s,'LOGIN','{\"event\":\"login\"}',%s)",(user['id'],user['id'],request.client.host if request.client else 'unknown'))
    return ok(token_wire(tokens(db,user)),'Вход выполнен')


@router.post('/auth/refresh',tags=['Authentication'])
def refresh(body:c.RefreshInput,db=DB):
    try: decode(body.refreshToken,'refresh')
    except (jwt.PyJWTError,ValueError): fail(401,'Недействительный refresh-токен')
    session=one(db,'SELECT * FROM auth_sessions WHERE refresh_hash=%s AND revoked_at IS NULL AND expires_at>now() FOR UPDATE',(digest(body.refreshToken),))
    if not session: fail(401,'Refresh-токен отозван или истёк')
    user=one(db,'SELECT * FROM users WHERE id=%s AND active',(session['user_id'],))
    if not user: fail(401,'Пользователь недоступен')
    return ok(token_wire(tokens(db,user,session['id'])))


@router.post('/auth/logout',tags=['Authentication'])
def logout(request:Request,db=DB):
    # Public and idempotent. Revoke a supplied valid session; always allow local logout.
    value=request.headers.get('authorization','')
    if value.lower().startswith('bearer '):
        try:
            claims=decode(value[7:])
            db.execute('UPDATE auth_sessions SET revoked_at=now() WHERE id=%s AND user_id=%s',(claims['sid'],claims['sub']))
        except jwt.PyJWTError: pass
    return ok(message='Вы вышли из системы')


@router.get('/auth/me',tags=['Authentication'])
def me(user=USER): return ok(wire(user,'user'))


@router.get('/equipment',tags=['Equipment'])
def equipment(request:Request,user=USER,db=DB):
    page,size=paging(request); q=searched(request)
    scope,args=equipment_scope(user)
    where=f'e.deleted_at IS NULL AND {scope}'
    states={'active':'active','repair':'in_repair','idle':'idle','decommissioned':'decommissioned'}
    raw=csv(request.query_params.get('status'))
    if any(x not in states for x in raw): fail(400,'Некорректный статус оборудования')
    where=add_csv(where,args,'e.status',','.join(states[x] for x in raw))
    where=workshop_filter(request,where,args)
    if q: where+=' AND (e.name ILIKE %s OR e.model ILIKE %s OR e.inventory_number ILIKE %s)'; args += [f'%{q}%']*3
    return ok(list_result(db,'FROM equipment e WHERE '+where,args,'SELECT e.*',page,size,'e.id','equipment'))


@router.get('/equipment/status-summary',tags=['Equipment'])
def summary(user=USER,db=DB):
    rows=catalog.equipment_summary(user,db)['data']; counts={wire(x,'equipment')['status']:x['count'] for x in rows}
    return ok([{'status':x,'count':counts.get(x,0)} for x in ('active','repair','idle','decommissioned')])


@router.get('/equipment/{item_id}',tags=['Equipment'])
def equipment_detail(item_id:str,user=USER,db=DB):
    data=catalog.equipment_detail(item_id,user,db)['data']
    histories=many(db,"SELECT id,new_data->>'status' status,created_at changed_at FROM audit_log WHERE entity='equipment' AND entity_id=%s AND new_data->>'status' IS DISTINCT FROM old_data->>'status' ORDER BY id",(item_id,))
    history=[{'id':str(x['id']),'equipmentId':item_id,'status':wire(x,'equipment')['status'],'changedAt':x['changed_at']} for x in histories]
    total=one(db,"SELECT equipment_downtime_hours(%s,'1900-01-01'::timestamptz,now()) n",(item_id,))['n']
    return ok({'equipment':wire({k:v for k,v in data.items() if k not in ('work_orders','maintenance_history','status_history')},'equipment'),
               'workshop':wire(one(db,'SELECT id,code AS short_name,name FROM workshops WHERE id=%s',(data['workshop_id'],))),
               'history':history,'workOrders':[wire(x,'order') for x in data['work_orders']],
               'schedule':[wire(x,'schedule') for x in data['maintenance_history']],'totalDowntimeHours':float(total)})


def eq_data(body):
    return {'name':body.name,'model':body.model,'workshop_id':body.workshopId,'commissioned_on':body.commissioningDate,
            'started_on':body.startDate or body.commissioningDate,'inventory_number':body.inventoryNumber or str(uuid4()),
            'serial_number':body.factoryNumber,'status':{'repair':'in_repair'}.get(body.status,body.status),
            'manufacturer':body.manufacturer,'warranty_until':body.warrantyUntil,'passport_url':body.passportUrl,'location':body.location}


@router.post('/equipment',status_code=201,tags=['Equipment'])
@idempotent
def equipment_create(body:c.EquipmentInput,request:Request,user=USER,db=DB):
    require(user,'admin','engineer')
    data=eq_data(body); data.update(created_by=user['id'],updated_by=user['id'])
    return ok(wire(insert(db,'equipment',data),'equipment'))


@router.put('/equipment/{item_id}',tags=['Equipment'])
def equipment_update(item_id:str,body:c.EquipmentPatch,user=USER,db=DB):
    require(user,'admin','engineer')
    old=scoped_equipment(db,user,item_id,True)
    merged=merge_checked(body,wire(old,'equipment'),c.EquipmentInput)
    if merged.status=='decommissioned' and one(db,"SELECT id FROM work_orders WHERE equipment_id=%s AND status NOT IN ('closed','cancelled') LIMIT 1",(item_id,)): fail(409,'Есть незакрытые заявки')
    data=eq_data(merged); data['updated_by']=user['id']
    return ok(wire(update(db,'equipment',item_id,data),'equipment'))


@router.delete('/equipment/{item_id}',tags=['Equipment'])
def equipment_delete(item_id:str,user=USER,db=DB):
    catalog.equipment_delete(item_id,user,db)
    return ok({'id':item_id})


@router.get('/maintenance-types',tags=['Maintenance types'])
def maintenance_types(request:Request,user=USER,db=DB):
    active=truth(request.query_params.get('isActive'))
    rows=many(db,'SELECT * FROM maintenance_types'+(' WHERE active=%s' if active is not None else '')+' ORDER BY code',([active] if active is not None else []))
    return ok([wire(x) for x in rows])


def mt_data(body):
    return {'code':body.code or 'TO-'+str(uuid4())[:8],'name':body.name,'description':body.description,
            'period_days':body.periodicityDays or None,'duration_hours':body.durationHours,'requires_stop':body.requiresStop,'active':body.isActive}


@router.get('/maintenance-types/{item_id}',tags=['Maintenance types'])
def maintenance_detail(item_id:str,user=USER,db=DB):
    row=one(db,'SELECT * FROM maintenance_types WHERE id=%s',(item_id,))
    if not row: fail(404,'Вид ТО не найден')
    return ok(wire(row))


@router.post('/maintenance-types',status_code=201,tags=['Maintenance types'])
def maintenance_create(body:c.MaintenanceInput,user=USER,db=DB):
    require(user,'admin','engineer')
    return ok(wire(insert(db,'maintenance_types',mt_data(body))))


@router.put('/maintenance-types/{item_id}',tags=['Maintenance types'])
def maintenance_update(item_id:str,body:c.MaintenancePatch,user=USER,db=DB):
    require(user,'admin','engineer')
    old=one(db,'SELECT * FROM maintenance_types WHERE id=%s FOR UPDATE',(item_id,))
    if not old: fail(404,'Вид ТО не найден')
    merged=merge_checked(body,wire(old),c.MaintenanceInput)
    if not merged.isActive and one(db,"SELECT id FROM schedules WHERE maintenance_type_id=%s AND status NOT IN ('completed','cancelled') LIMIT 1",(item_id,)): fail(409,'Есть активные записи графика')
    return ok(wire(update(db,'maintenance_types',item_id,mt_data(merged))))


@router.delete('/maintenance-types/{item_id}',tags=['Maintenance types'])
def maintenance_delete(item_id:str,user=USER,db=DB):
    return maintenance_update(item_id,c.MaintenancePatch(isActive=False),user,db)


@router.get('/materials',tags=['Materials'])
def materials(request:Request,user=USER,db=DB):
    where='active'; args=[]; q=searched(request)
    if q: where+=' AND (name ILIKE %s OR code ILIKE %s OR location ILIKE %s)'; args += [f'%{q}%']*3
    if truth(request.query_params.get('lowStock')): where+=' AND quantity<=min_quantity'
    return ok([wire(x,'material') for x in many(db,'SELECT * FROM materials WHERE '+where+' ORDER BY code',args)])


@router.get('/materials/{item_id}',tags=['Materials'])
def material_detail(item_id:str,user=USER,db=DB):
    row=one(db,'SELECT * FROM materials WHERE id=%s',(item_id,))
    if not row: fail(404,'Материал не найден')
    scope,args=order_scope(user)
    return ok({'material':wire(row),'usages':[wire(x,'usage') for x in many(db,f'SELECT u.* FROM material_usages u JOIN work_orders w ON w.id=u.work_order_id WHERE u.material_id=%s AND {scope} ORDER BY u.created_at DESC LIMIT 200',[item_id,*args])]})


def material_data(body):
    return {'name':body.name,'code':body.code or 'M-'+str(uuid4())[:8],'unit':body.unit,'quantity':body.quantity,
            'min_quantity':body.minQuantity,'price':body.price,'location':body.storagePlace,'supplier':body.supplier}


@router.post('/materials',status_code=201,tags=['Materials'])
@idempotent
def material_create(body:c.MaterialInput,request:Request,user=USER,db=DB):
    require(user,'admin','engineer')
    return ok(wire(insert(db,'materials',material_data(body))))


@router.put('/materials/{item_id}',tags=['Materials'])
def material_update(item_id:str,body:c.MaterialPatch,user=USER,db=DB):
    require(user,'admin','engineer')
    old=one(db,'SELECT * FROM materials WHERE id=%s FOR UPDATE',(item_id,))
    if not old: fail(404,'Материал не найден')
    merged=merge_checked(body,wire(old),c.MaterialInput)
    return ok(wire(update(db,'materials',item_id,material_data(merged))))


SCHEDULE_SELECT='SELECT sc.*,e.name equipment_name,e.model equipment_model,e.inventory_number equipment_inventory_number,e.workshop_id,mt.name maintenance_type_name,b.code brigade_code'


def schedule_rows(request,user,db,mode=None):
    scope,args=equipment_scope(user); where=f'e.deleted_at IS NULL AND {scope}'
    if user['role']=='brigade_member': where+=' AND sc.brigade_id=%s'; args.append(user['brigade_id'])
    where=workshop_filter(request,where,args)
    for param,col in [('equipmentId','sc.equipment_id'),('maintenanceTypeId','sc.maintenance_type_id')]:
        where=add_csv(where,args,col,request.query_params.get(param))
    statuses=csv(request.query_params.get('status'))
    if 'overdue' in statuses:
        where+=" AND sc.planned_date<CURRENT_DATE AND sc.status NOT IN ('completed','cancelled')"
    elif statuses:
        mapping={'done':'completed','canceled':'cancelled','planned':'planned','assigned':'assigned','in_progress':'in_progress'}
        if any(x not in mapping for x in statuses): fail(400,'Некорректный статус графика')
        where=add_csv(where,args,'sc.status',','.join(mapping[x] for x in statuses))
    for key,op in [('from','>='),('to','<=')]:
        value=request.query_params.get(key)
        if value:
            try: value=date.fromisoformat(value[:10])
            except ValueError: fail(400,'Некорректная дата графика')
            where+=f' AND sc.planned_date{op}%s'; args.append(value)
    q=searched(request)
    if q: where+=' AND (e.name ILIKE %s OR e.model ILIKE %s OR e.inventory_number ILIKE %s)'; args += [f'%{q}%']*3
    if mode=='upcoming':
        try: days=int(request.query_params.get('days','7'))
        except ValueError: fail(400,'Некорректный days')
        if not 0<=days<=365: fail(400,'days от 0 до 365')
        where+=" AND sc.planned_date BETWEEN CURRENT_DATE AND CURRENT_DATE+%s AND sc.status NOT IN ('completed','cancelled')"; args.append(days)
    if mode=='overdue': where+=" AND sc.planned_date<CURRENT_DATE AND sc.status NOT IN ('completed','cancelled')"
    base='FROM schedules sc JOIN equipment e ON e.id=sc.equipment_id JOIN maintenance_types mt ON mt.id=sc.maintenance_type_id LEFT JOIN brigades b ON b.id=sc.brigade_id WHERE '+where
    if mode:
        result=[wire(x,'schedule') for x in many(db,SCHEDULE_SELECT+' '+base+' ORDER BY sc.planned_date,sc.id LIMIT 10000',args)]
        if mode=='overdue':
            for x in result: x['status']='overdue'
        return result
    page,size=paging(request)
    return list_result(db,base,args,SCHEDULE_SELECT,page,size,'sc.planned_date,sc.id','schedule')


@router.get('/maintenance-schedule',tags=['Maintenance schedule'])
def schedule_list(request:Request,user=USER,db=DB): return ok(schedule_rows(request,user,db))


@router.get('/maintenance-schedule/upcoming',tags=['Maintenance schedule'])
def schedule_upcoming(request:Request,user=USER,db=DB): return ok(schedule_rows(request,user,db,'upcoming'))


@router.get('/maintenance-schedule/overdue',tags=['Maintenance schedule'])
def schedule_overdue(request:Request,user=USER,db=DB): return ok(schedule_rows(request,user,db,'overdue'))


@router.get('/maintenance-schedule/{item_id}',tags=['Maintenance schedule'])
def schedule_detail(item_id:str,user=USER,db=DB):
    catalog.schedule_detail(item_id,user,db)
    row=one(db,SCHEDULE_SELECT+' FROM schedules sc JOIN equipment e ON e.id=sc.equipment_id '
            'JOIN maintenance_types mt ON mt.id=sc.maintenance_type_id '
            'LEFT JOIN brigades b ON b.id=sc.brigade_id WHERE sc.id=%s',(item_id,))
    return ok(wire(row,'schedule'))


@router.post('/maintenance-schedule',status_code=201,tags=['Maintenance schedule'])
@idempotent
def schedule_create(body:c.ScheduleInput,request:Request,user=USER,db=DB):
    native=s.Schedule(equipment_id=body.equipmentId,maintenance_type_id=body.maintenanceTypeId,planned_date=body.plannedDate,brigade_id=body.brigadeId)
    row=catalog.schedule_create(native,user,db)['data']
    if body.note is not None: row=update(db,'schedules',row['id'],{'note':body.note})
    return ok(wire(row,'schedule'))


@router.put('/maintenance-schedule/{item_id}',tags=['Maintenance schedule'])
def schedule_update(item_id:str,body:c.SchedulePatch,user=USER,db=DB):
    old=catalog.schedule_detail(item_id,user,db)['data']
    merged=merge_checked(body,wire(old,'schedule'),c.ScheduleInput)
    native=s.Schedule(equipment_id=merged.equipmentId,maintenance_type_id=merged.maintenanceTypeId,planned_date=merged.plannedDate,brigade_id=merged.brigadeId)
    row=catalog.schedule_update(item_id,native,user,db)['data']
    if 'note' in body.model_fields_set: row=update(db,'schedules',item_id,{'note':body.note})
    return ok(wire(row,'schedule'))


@router.delete('/maintenance-schedule/{item_id}',tags=['Maintenance schedule'])
def schedule_delete(item_id:str,user=USER,db=DB):
    catalog.schedule_cancel(item_id,s.Reason(reason='Отменено пользователем'),user,db)
    return ok({'id':item_id})


@router.post('/maintenance-schedule/{item_id}/create-request',status_code=201,tags=['Maintenance schedule'])
@idempotent
def schedule_request(item_id:str,request:Request,user=USER,db=DB):
    return ok(order_row(db,catalog.schedule_order(item_id,user,db)['data']))


ORDER_SELECT='SELECT w.*,e.workshop_id,e.name equipment_name,e.model equipment_model,b.code brigade_code,u.full_name created_by_name'
ORDER_JOIN='FROM work_orders w JOIN equipment e ON e.id=w.equipment_id LEFT JOIN brigades b ON b.id=w.brigade_id JOIN users u ON u.id=w.created_by'


def order_row(db,row):
    full=one(db,ORDER_SELECT+' '+ORDER_JOIN+' WHERE w.id=%s',(row['id'],))
    return wire(full,'order')


@router.get('/work-orders',tags=['Work orders'])
def orders(request:Request,user=USER,db=DB):
    page,size=paging(request); scope,args=order_scope(user); where=scope
    state_map={'canceled':'cancelled','created':'created','assigned':'assigned','in_progress':'in_progress','awaiting_parts':'awaiting_parts','completed':'completed','closed':'closed'}
    vals=csv(request.query_params.get('status'))
    if any(x not in state_map for x in vals): fail(400,'Некорректный статус заявки')
    where=add_csv(where,args,'w.status',','.join(state_map[x] for x in vals))
    for param,col,allowed in [('priority','w.priority',('low','medium','high','critical')),('type','w.type',('planned','emergency','current')),('equipmentId','w.equipment_id',None),('brigadeId','w.brigade_id',None),('createdById','w.created_by',None)]:
        where=add_csv(where,args,col,request.query_params.get(param),allowed)
    where=workshop_filter(request,where,args)
    q=searched(request)
    if q:
        where+=' AND (w.number ILIKE %s OR w.description ILIKE %s OR w.cause ILIKE %s OR e.name ILIKE %s OR e.model ILIKE %s)'; args += [f'%{q}%']*5
    if truth(request.query_params.get('overdue')): where+=" AND w.planned_end<now() AND w.status NOT IN ('completed','closed','cancelled')"
    from .analytics import parse_boundary
    for key,op in [('from','>='),('to','<')]:
        if request.query_params.get(key): where+=f' AND w.created_at{op}%s'; args.append(parse_boundary(request.query_params[key],end=key=='to'))
    sorts={'number':'w.number','status':'w.status','priority':"CASE w.priority WHEN 'low' THEN 1 WHEN 'medium' THEN 2 WHEN 'high' THEN 3 ELSE 4 END",'type':'w.type','createdAt':'w.created_at','plannedStart':'w.planned_start','plannedEnd':'w.planned_end','equipmentName':'e.name','brigadeCode':'b.code','createdByName':'u.full_name','updatedAt':'w.updated_at','actualEnd':'w.actual_end'}
    raw_sort=request.query_params.get('sort','createdAt_desc'); direction=request.query_params.get('order','desc')
    sort=raw_sort
    if raw_sort.endswith(('_asc','_desc')): sort=raw_sort.rsplit('_',1)[0]
    if sort not in sorts: sort='createdAt'
    if direction not in ('asc','desc'): fail(400,'Некорректное направление сортировки')
    direction='asc' if direction=='asc' or raw_sort.endswith('_asc') else 'desc'
    return ok(list_result(db,ORDER_JOIN+' WHERE '+where,args,ORDER_SELECT,page,size,sorts[sort]+' '+direction+',w.number,w.id','order'))


@router.post('/work-orders',status_code=201,tags=['Work orders'])
@idempotent
def order_create(body:c.OrderInput,request:Request,user=USER,db=DB):
    start=body.plannedStart or now()+timedelta(minutes=1)
    end=body.plannedEnd or start+timedelta(hours=8)
    native=s.WorkOrder(equipment_id=body.equipmentId,maintenance_type_id=body.maintenanceTypeId,type=body.type,priority=body.priority,description=body.description,cause=body.reason,planned_start=start,planned_end=end)
    row=service.create(native,user,db)['data']
    if body.brigadeId:
        catalog.valid_brigade(db,scoped_equipment(db,user,body.equipmentId),body.brigadeId)
        row=update(db,'work_orders',row['id'],{'brigade_id':body.brigadeId})
    if body.priority=='critical': service.notify(db,row,f'Критическая заявка {row["number"]}')
    return ok(order_row(db,row))


@router.get('/work-orders/{item_id}',tags=['Work orders'])
def order_detail(item_id:str,user=USER,db=DB):
    data=service.detail(item_id,user,db)['data']
    timeline=many(db,"SELECT id,new_data->>'status' status,actor_id,created_at FROM audit_log WHERE entity='work_orders' AND entity_id=%s AND new_data->>'status' IS DISTINCT FROM old_data->>'status' ORDER BY id",(item_id,))
    return ok({'workOrder':order_row(db,data),'timeline':[{'id':str(x['id']),'workOrderId':item_id,'status':wire(x,'order')['status'],'changedById':x['actor_id'],'changedAt':x['created_at']} for x in timeline],
               'materials':[dict(wire(x,'usage'),materialName=x['name']) for x in data['materials']],
               'equipment':wire(data['equipment'],'equipment'),'brigade':wire(data['brigade']),
               'createdBy':wire(one(db,'SELECT id,full_name,position FROM users WHERE id=%s',(data['created_by'],)),'user')})


@router.put('/work-orders/{item_id}',tags=['Work orders'])
def order_update(item_id:str,body:c.OrderPatch,user=USER,db=DB):
    require(user,'admin','engineer','master')
    row=scoped_order(db,user,item_id,True)
    if row['status'] in ('completed','closed','cancelled'): fail(409,'Заявка завершена')
    if user['role']=='engineer' and row['created_by']!=user['id']: fail(403,'Изменять можно только свои заявки')
    merged=merge_checked(body,order_row(db,row),c.OrderInput)
    if merged.brigadeId!=row['brigade_id'] and row['status'] not in ('created','assigned'): fail(409,'Нельзя сменить бригаду после начала работ')
    catalog.valid_brigade(db,scoped_equipment(db,user,row['equipment_id']),merged.brigadeId)
    checked=s.WorkOrder(equipment_id=row['equipment_id'],maintenance_type_id=row['maintenance_type_id'],type=merged.type,priority=merged.priority,description=merged.description,cause=merged.reason,planned_start=merged.plannedStart,planned_end=merged.plannedEnd)
    data=checked.model_dump(exclude={'equipment_id','maintenance_type_id'}); data['brigade_id']=merged.brigadeId
    return ok(order_row(db,update(db,'work_orders',item_id,data)))


@router.delete('/work-orders/{item_id}',tags=['Work orders'])
def order_delete(item_id:str,user=USER,db=DB):
    service.delete(item_id,user,db)
    return ok({'id':item_id})


@router.post('/work-orders/{item_id}/assign',tags=['Work orders'])
def order_assign(item_id:str,body:c.AssignInput,user=USER,db=DB):
    return ok(order_row(db,service.assign(item_id,s.Assignment(brigade_id=body.brigadeId),user,db)['data']))


@router.post('/work-orders/{item_id}/start',tags=['Work orders'])
@idempotent
def order_start(item_id:str,request:Request,body:c.StartInput=c.StartInput(),user=USER,db=DB):
    row=scoped_order(db,user,item_id,True)
    result=service.resume(item_id,user,db) if row['status']=='awaiting_parts' else service.start(item_id,user,db,body.actualStart)
    return ok(order_row(db,result['data']))


@router.post('/work-orders/{item_id}/complete',tags=['Work orders'])
@idempotent
def order_complete(item_id:str,body:c.CompleteInput,request:Request,user=USER,db=DB):
    # Contract allows repeated material rows; aggregate before the transactional stock operation.
    totals=defaultdict(lambda:0)
    for item in body.materials: totals[item.materialId]+=item.quantity
    native=s.Completion(report=body.report,actual_end=body.actualEnd,materials=[s.Usage(material_id=k,quantity=v,comment='Списание по заявке') for k,v in totals.items()])
    return ok(order_row(db,service.complete(item_id,native,user,db)['data']))


@router.post('/work-orders/{item_id}/close',tags=['Work orders'])
def order_close(item_id:str,user=USER,db=DB): return ok(order_row(db,service.close(item_id,user,db)['data']))


@router.post('/work-orders/{item_id}/cancel',tags=['Work orders'])
def order_cancel(item_id:str,body:c.ReasonInput=c.ReasonInput(),user=USER,db=DB): return ok(order_row(db,service.cancel(item_id,s.Reason(reason=body.reason),user,db)['data']))


@router.post('/work-orders/{item_id}/await-parts',tags=['Work orders'])
def order_wait(item_id:str,body:c.ReasonInput,user=USER,db=DB): return ok(order_row(db,service.wait_parts(item_id,s.Reason(reason=body.reason),user,db)['data']))


@router.post('/work-orders/{item_id}/resume',tags=['Work orders'])
def order_resume(item_id:str,user=USER,db=DB): return ok(order_row(db,service.resume(item_id,user,db)['data']))


@router.post('/work-orders/{item_id}/materials',status_code=201,tags=['Materials'])
def order_usage(item_id:str,body:c.UsageInput,user=USER,db=DB): return ok(wire(service.usage(item_id,s.Usage(material_id=body.materialId,quantity=body.quantity,comment=body.comment),user,db)['data'],'usage'))
