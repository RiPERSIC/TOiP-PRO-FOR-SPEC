from datetime import datetime, time, timedelta, timezone
from uuid import UUID
from fastapi import APIRouter, Query
from pydantic import create_model
from psycopg import sql
from . import schemas as s
from .db import one, many, insert, update
from .errors import ok, fail
from .security import DB, USER, require, equipment_scope, order_scope, scoped_equipment, now

router=APIRouter(tags=['Catalogs and planning'])


def page_result(db,table,where,args,page,page_size,sort='name',descending=False,alias='t'):
    total=one(db,f'SELECT count(*) n FROM {table} {alias} WHERE {where}',args)['n']
    # sort and table are application constants, not raw request strings.
    items=many(db,f'SELECT {alias}.* FROM {table} {alias} WHERE {where} ORDER BY {alias}.{sort} '+
               ('DESC' if descending else 'ASC')+f', {alias}.id LIMIT %s OFFSET %s',
               [*args,page_size,(page-1)*page_size])
    return {'items':items,'total':total,'page':page,'page_size':page_size}


PAGE=Query(default=1,ge=1)
SIZE=Query(default=25,ge=1,le=100)


@router.get('/equipment')
def equipment(q:str='',status:s.EquipmentStatus|None=None,workshop_id:UUID|None=None,model:str='',
              page:int=PAGE,page_size:int=SIZE,sort:str='inventory_number',descending:bool=False,user=USER,db=DB):
    if sort not in s.Equipment.model_fields: fail(400,'Неизвестный столбец сортировки')
    scope,args=equipment_scope(user,'t')
    where=f't.deleted_at IS NULL AND {scope}'
    if q:
        where+=' AND (t.name ILIKE %s OR t.inventory_number ILIKE %s)'; args += [f'%{q}%',f'%{q}%']
    for key,value in [('status',status),('workshop_id',workshop_id),('model',model or None)]:
        if value is not None: where+=f' AND t.{key}=%s'; args.append(value)
    return ok(page_result(db,'equipment',where,args,page,page_size,sort,descending))


@router.get('/equipment/summary')
def equipment_summary(user=USER,db=DB):
    scope,args=equipment_scope(user)
    return ok(many(db,f'SELECT e.status,count(*) count FROM equipment e WHERE e.deleted_at IS NULL AND {scope} GROUP BY e.status',args))


@router.get('/equipment/{item_id}')
def equipment_detail(item_id:UUID,user=USER,db=DB):
    row=scoped_equipment(db,user,item_id)
    scope,args=order_scope(user)
    row['work_orders']=many(db,f'SELECT w.* FROM work_orders w WHERE w.equipment_id=%s AND {scope} ORDER BY w.created_at DESC',[item_id,*args])
    row['maintenance_history']=many(db,'SELECT sc.*,mt.code,mt.name FROM schedules sc JOIN maintenance_types mt ON mt.id=sc.maintenance_type_id WHERE sc.equipment_id=%s ORDER BY sc.planned_date DESC',(item_id,))
    row['status_history']=many(db,"SELECT old_data->>'status' old_status,new_data->>'status' new_status,created_at,actor_id FROM audit_log WHERE entity='equipment' AND entity_id=%s AND old_data->>'status' IS DISTINCT FROM new_data->>'status' ORDER BY id",(item_id,))
    return ok(row)


def equipment_write(item_id,body,user,db):
    require(user,'admin','engineer','master')
    if user['role']=='master' and body.workshop_id!=user['workshop_id']: fail(403,'Доступен только ваш цех')
    data=body.model_dump()
    data['updated_by']=user['id']
    if item_id:
        scoped_equipment(db,user,item_id,True)
        if body.status=='decommissioned' and one(db,"SELECT id FROM work_orders WHERE equipment_id=%s AND status NOT IN ('closed','cancelled') LIMIT 1",(item_id,)):
            fail(409,'Есть незакрытые заявки')
        return ok(update(db,'equipment',item_id,data))
    data['created_by']=user['id']
    return ok(insert(db,'equipment',data))


@router.post('/equipment',status_code=201)
def equipment_create(body:s.Equipment,user=USER,db=DB):
    return equipment_write(None,body,user,db)


@router.put('/equipment/{item_id}')
def equipment_update(item_id:UUID,body:s.Equipment,user=USER,db=DB):
    return equipment_write(item_id,body,user,db)


@router.delete('/equipment/{item_id}')
def equipment_delete(item_id:UUID,user=USER,db=DB):
    require(user,'admin','engineer','master')
    scoped_equipment(db,user,item_id,True)
    if one(db,'SELECT id FROM work_orders WHERE equipment_id=%s UNION ALL SELECT id FROM schedules WHERE equipment_id=%s LIMIT 1',(item_id,item_id)):
        fail(409,'Оборудование имеет связанные заявки или график ТО')
    update(db,'equipment',item_id,{'deleted_at':now(),'updated_by':user['id']})
    return ok(message='Оборудование удалено из реестра')


def register_catalog(path,table,model,write_roles,sort_default='name'):
    def list_items(q:str='',active:bool|None=None,low_stock:bool=False,page:int=PAGE,page_size:int=SIZE,
                   sort:str=sort_default,descending:bool=False,user=USER,db=DB):
        if sort not in model.model_fields: fail(400,'Неизвестный столбец сортировки')
        where='TRUE'; args=[]
        if q: where+=' AND (t.name ILIKE %s OR t.code ILIKE %s)'; args += [f'%{q}%',f'%{q}%']
        if active is not None and 'active' in model.model_fields: where+=' AND t.active=%s'; args.append(active)
        if low_stock and table=='materials': where+=' AND t.quantity<=t.min_quantity'
        if table=='workshops' and user['role']=='master': where+=' AND t.id=%s'; args.append(user['workshop_id'])
        if table=='workshops' and user['role']=='brigade_member':
            where+=' AND t.id=(SELECT workshop_id FROM brigades WHERE id=%s)'; args.append(user['brigade_id'])
        if table=='brigades' and user['role']=='master': where+=' AND (t.workshop_id=%s OR t.workshop_id IS NULL)'; args.append(user['workshop_id'])
        if table=='brigades' and user['role']=='brigade_member': where+=' AND t.id=%s'; args.append(user['brigade_id'])
        return ok(page_result(db,table,where,args,page,page_size,sort,descending))

    def get_item(item_id:UUID,user=USER,db=DB):
        row=one(db,sql.SQL('SELECT * FROM {} WHERE id=%s').format(sql.Identifier(table)),(item_id,))
        if not row: fail(404,'Запись не найдена')
        if table=='workshops' and user['role']=='master' and row['id']!=user['workshop_id']: fail(404,'Цех не найден')
        if table=='workshops' and user['role']=='brigade_member':
            b=one(db,'SELECT workshop_id FROM brigades WHERE id=%s',(user['brigade_id'],))
            if not b or row['id']!=b['workshop_id']: fail(404,'Цех не найден')
        if table=='brigades':
            if user['role']=='master' and row['workshop_id'] not in (None,user['workshop_id']): fail(404,'Бригада не найдена')
            if user['role']=='brigade_member' and row['id']!=user['brigade_id']: fail(404,'Бригада не найдена')
            row['members']=many(db,'SELECT id,full_name,active FROM users WHERE brigade_id=%s',(item_id,))
            scope,args=order_scope(user)
            row['orders']=many(db,f'SELECT w.* FROM work_orders w WHERE w.brigade_id=%s AND {scope} ORDER BY w.created_at DESC LIMIT 100',[item_id,*args])
        if table=='materials':
            scope,args=order_scope(user)
            row['usages']=many(db,f'SELECT u.* FROM material_usages u JOIN work_orders w ON w.id=u.work_order_id WHERE u.material_id=%s AND {scope} ORDER BY u.created_at DESC LIMIT 100',[item_id,*args])
        return ok(row)

    def create_item(body:model,user=USER,db=DB):
        require(user,*write_roles)
        return ok(insert(db,table,body.model_dump()))

    def replace_item(item_id:UUID,body:model,user=USER,db=DB):
        require(user,*write_roles)
        if table=='maintenance_types' and not body.active:
            if one(db,"SELECT id FROM schedules WHERE maintenance_type_id=%s AND status NOT IN ('completed','cancelled') LIMIT 1",(item_id,)):
                fail(409,'Есть активные записи графика ТО')
        row=update(db,table,item_id,body.model_dump())
        if not row: fail(404,'Запись не найдена')
        return ok(row)

    def delete_item(item_id:UUID,user=USER,db=DB):
        require(user,*write_roles)
        if table=='maintenance_types' and one(db,"SELECT id FROM schedules WHERE maintenance_type_id=%s AND status NOT IN ('completed','cancelled') LIMIT 1",(item_id,)):
            fail(409,'Есть активные записи графика ТО')
        if 'active' in model.model_fields:
            row=update(db,table,item_id,{'active':False})
        else:
            row=db.execute(sql.SQL('DELETE FROM {} WHERE id=%s RETURNING *').format(sql.Identifier(table)),(item_id,)).fetchone()
        if not row: fail(404,'Запись не найдена')
        return ok(message='Запись деактивирована или удалена')

    for fn,suffix,method,code in [(list_items,'','GET',200),(get_item,'/{item_id}','GET',200),
                                 (create_item,'','POST',201),(replace_item,'/{item_id}','PUT',200),(delete_item,'/{item_id}','DELETE',200)]:
        router.add_api_route(path+suffix,fn,methods=[method],status_code=code,name=f'{table}_{fn.__name__}',operation_id=f'{table}_{fn.__name__}')


register_catalog('/workshops','workshops',s.Workshop,['admin'])
register_catalog('/brigades','brigades',s.Brigade,['admin','engineer','manager'])
register_catalog('/maintenance-types','maintenance_types',s.MaintenanceType,['admin','engineer'])
register_catalog('/materials','materials',s.Material,['admin','engineer'])


def valid_brigade(db,equipment,brigade_id):
    if not brigade_id: return
    b=one(db,'SELECT * FROM brigades WHERE id=%s AND active',(brigade_id,))
    if not b or b['workshop_id'] not in (None,equipment['workshop_id']): fail(409,'Бригада недоступна для этого цеха')


@router.get('/schedules')
def schedules(equipment_id:UUID|None=None,workshop_id:UUID|None=None,status:str|None=None,
              maintenance_type_id:UUID|None=None,start:s.date|None=None,end:s.date|None=None,
              upcoming_days:int|None=Query(default=None,ge=0,le=365),overdue:bool=False,
              page:int=PAGE,page_size:int=SIZE,user=USER,db=DB):
    scope,args=equipment_scope(user)
    where=f'e.deleted_at IS NULL AND {scope}'
    for key,value in [('sc.equipment_id',equipment_id),('e.workshop_id',workshop_id),('sc.maintenance_type_id',maintenance_type_id)]:
        if value is not None: where+=f' AND {key}=%s'; args.append(value)
    if user['role']=='brigade_member': where+=' AND sc.brigade_id=%s'; args.append(user['brigade_id'])
    if status:
        if status=='overdue': overdue=True
        else: where+=' AND sc.status=%s'; args.append(status)
    if start: where+=' AND sc.planned_date>=%s'; args.append(start)
    if end: where+=' AND sc.planned_date<=%s'; args.append(end)
    if upcoming_days is not None:
        where+=" AND sc.planned_date BETWEEN CURRENT_DATE AND CURRENT_DATE+%s AND sc.status NOT IN ('completed','cancelled')"; args.append(upcoming_days)
    if overdue: where+=" AND sc.planned_date<CURRENT_DATE AND sc.status NOT IN ('completed','cancelled')"
    base=f'FROM schedules sc JOIN equipment e ON e.id=sc.equipment_id JOIN maintenance_types mt ON mt.id=sc.maintenance_type_id WHERE {where}'
    count=one(db,'SELECT count(*) n '+base,args)['n']
    items=many(db,"SELECT sc.*,e.name equipment_name,e.inventory_number,mt.code maintenance_code,(sc.planned_date<CURRENT_DATE AND sc.status NOT IN ('completed','cancelled')) overdue "+base+' ORDER BY sc.planned_date,sc.id LIMIT %s OFFSET %s',[*args,page_size,(page-1)*page_size])
    return ok({'items':items,'total':count,'page':page,'page_size':page_size})


@router.get('/schedules/{item_id}')
def schedule_detail(item_id:UUID,user=USER,db=DB):
    row=one(db,'SELECT * FROM schedules WHERE id=%s',(item_id,))
    if not row: fail(404,'Запись графика не найдена')
    scoped_equipment(db,user,row['equipment_id'])
    if user['role']=='brigade_member' and row['brigade_id']!=user['brigade_id']: fail(404,'Запись графика не найдена')
    return ok(row)


def schedule_write(item_id,body,user,db):
    require(user,'admin','engineer','master')
    e=scoped_equipment(db,user,body.equipment_id,True)
    if e['status']=='decommissioned': fail(409,'Оборудование списано')
    if body.planned_date<now().date(): fail(400,'Плановая дата уже прошла')
    if not one(db,'SELECT id FROM maintenance_types WHERE id=%s AND active',(body.maintenance_type_id,)): fail(400,'Вид ТО недоступен')
    valid_brigade(db,e,body.brigade_id)
    data=body.model_dump(); data['status']='assigned' if body.brigade_id else 'planned'
    if item_id:
        schedule_detail(item_id,user,db)
        if one(db,'SELECT id FROM work_orders WHERE schedule_id=%s',(item_id,)): fail(409,'Из графика уже создана заявка')
        return ok(update(db,'schedules',item_id,data))
    return ok(insert(db,'schedules',data))


@router.post('/schedules',status_code=201)
def schedule_create(body:s.Schedule,user=USER,db=DB): return schedule_write(None,body,user,db)


@router.put('/schedules/{item_id}')
def schedule_update(item_id:UUID,body:s.Schedule,user=USER,db=DB): return schedule_write(item_id,body,user,db)


@router.post('/schedules/{item_id}/cancel')
def schedule_cancel(item_id:UUID,body:s.Reason,user=USER,db=DB):
    require(user,'admin','engineer','master')
    row=schedule_detail(item_id,user,db)['data']
    if row['status'] in ('completed','cancelled') or one(db,"SELECT id FROM work_orders WHERE schedule_id=%s AND status<>'cancelled'",(item_id,)):
        fail(409,'Сначала отмените связанную заявку; выполненный график не отменяется')
    return ok(update(db,'schedules',item_id,{'status':'cancelled','cancel_reason':body.reason}))


@router.post('/schedules/{item_id}/create-order',status_code=201)
def schedule_order(item_id:UUID,user=USER,db=DB):
    require(user,'admin','engineer','master')
    row=one(db,'SELECT * FROM schedules WHERE id=%s FOR UPDATE',(item_id,))
    if not row: fail(404,'Запись графика не найдена')
    e=scoped_equipment(db,user,row['equipment_id'])
    if row['status'] in ('completed','cancelled') or e['status']=='decommissioned': fail(409,'Запись недоступна')
    if one(db,'SELECT id FROM work_orders WHERE schedule_id=%s',(item_id,)): fail(409,'Заявка уже создана')
    mt=one(db,'SELECT * FROM maintenance_types WHERE id=%s AND active',(row['maintenance_type_id'],))
    if not mt: fail(409,'Вид ТО деактивирован')
    norm=one(db,'SELECT duration_hours FROM maintenance_norms WHERE equipment_id=%s AND maintenance_type_id=%s',(e['id'],mt['id']))
    start=max(datetime.combine(row['planned_date'],time(8),tzinfo=timezone(timedelta(hours=3))),now()+timedelta(minutes=1))
    order=insert(db,'work_orders',{'equipment_id':e['id'],'maintenance_type_id':mt['id'],'schedule_id':item_id,
        'created_by':user['id'],'type':'planned','priority':'medium','description':f'Плановое ТО по графику: {mt["code"]}',
        'planned_start':start,'planned_end':start+timedelta(hours=float((norm or mt)['duration_hours']))})
    if row['brigade_id']:
        valid_brigade(db,e,row['brigade_id'])
        order=update(db,'work_orders',order['id'],{'brigade_id':row['brigade_id'],'status':'assigned'})
    return ok(order)
