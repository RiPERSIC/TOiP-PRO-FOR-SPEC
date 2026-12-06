from datetime import timedelta
from uuid import UUID
from fastapi import APIRouter, Query
from . import schemas as s
from .db import one, many, insert, update
from .errors import ok, fail
from .security import DB, USER, require, order_scope, scoped_order, scoped_equipment, now, require_brigade_leader
from .catalog import PAGE, SIZE, valid_brigade

router=APIRouter(tags=['Work orders'])


def notify(db,order,message):
    targets=many(db,"SELECT id FROM users WHERE active AND (id=%s OR (brigade_id=%s AND role='brigade_member') OR (workshop_id=(SELECT workshop_id FROM equipment WHERE id=%s) AND role='master'))",(order['created_by'],order['brigade_id'],order['equipment_id']))
    for target in targets: insert(db,'notifications',{'user_id':target['id'],'message':message,'entity_id':order['id']})


@router.get('/work-orders')
def orders(status:s.OrderStatus|None=None,priority:s.Priority|None=None,type:s.OrderType|None=None,
           equipment_id:UUID|None=None,brigade_id:UUID|None=None,workshop_id:UUID|None=None,created_by:UUID|None=None,
           start:s.datetime|None=None,end:s.datetime|None=None,completed_start:s.datetime|None=None,completed_end:s.datetime|None=None,
           q:str='',overdue:bool=False,page:int=PAGE,page_size:int=SIZE,sort:str='created_at',descending:bool=True,user=USER,db=DB):
    allowed={'number','status','priority','type','planned_start','planned_end','created_at','actual_end'}
    if sort not in allowed: fail(400,'Неизвестный столбец сортировки')
    scope,args=order_scope(user)
    where=scope
    for key,value in [('w.status',status),('w.priority',priority),('w.type',type),('w.equipment_id',equipment_id),('w.brigade_id',brigade_id),('e.workshop_id',workshop_id),('w.created_by',created_by)]:
        if value is not None: where+=f' AND {key}=%s'; args.append(value)
    for key,op,value in [('w.created_at','>=',start),('w.created_at','<',end),('w.actual_end','>=',completed_start),('w.actual_end','<',completed_end)]:
        if value is not None: where+=f' AND {key}{op}%s'; args.append(value)
    if q: where+=' AND (w.number ILIKE %s OR w.description ILIKE %s OR e.inventory_number ILIKE %s)'; args += [f'%{q}%']*3
    if overdue: where+=" AND w.planned_end<now() AND w.status NOT IN ('completed','closed','cancelled')"
    base=f'FROM work_orders w JOIN equipment e ON e.id=w.equipment_id WHERE {where}'
    total=one(db,'SELECT count(*) n '+base,args)['n']
    items=many(db,'SELECT w.*,e.name equipment_name,e.inventory_number,e.workshop_id '+base+f' ORDER BY w.{sort} '+('DESC' if descending else 'ASC')+',w.id LIMIT %s OFFSET %s',[*args,page_size,(page-1)*page_size])
    return ok({'items':items,'total':total,'page':page,'page_size':page_size})


@router.get('/work-orders/{item_id}')
def detail(item_id:UUID,user=USER,db=DB):
    row=scoped_order(db,user,item_id)
    row['equipment']=scoped_equipment(db,user,row['equipment_id'])
    row['materials']=many(db,'SELECT u.*,m.name,m.code,m.unit FROM material_usages u JOIN materials m ON m.id=u.material_id WHERE u.work_order_id=%s ORDER BY u.created_at',(item_id,))
    row['timeline']=many(db,"SELECT old_data->>'status' old_status,new_data->>'status' status,actor_id,created_at FROM audit_log WHERE entity='work_orders' AND entity_id=%s AND old_data->>'status' IS DISTINCT FROM new_data->>'status' ORDER BY id",(item_id,))
    row['brigade']=one(db,'SELECT * FROM brigades WHERE id=%s',(row['brigade_id'],)) if row['brigade_id'] else None
    row['downtime_hours']=max(0,(min(row['actual_end'] or now(),now())-row['actual_start']).total_seconds()/3600) if row['actual_start'] else 0
    return ok(row)


@router.post('/work-orders',status_code=201)
def create(body:s.WorkOrder,user=USER,db=DB):
    require(user,'admin','engineer','master')
    equipment=scoped_equipment(db,user,body.equipment_id,True)
    if equipment['status']!='active': fail(409,'Новая заявка создаётся только для активного оборудования')
    if body.maintenance_type_id and not one(db,'SELECT id FROM maintenance_types WHERE id=%s AND active',(body.maintenance_type_id,)):
        fail(400,'Вид ТО недоступен')
    data=body.model_dump(); data['created_by']=user['id']
    return ok(insert(db,'work_orders',data))


@router.patch('/work-orders/{item_id}')
def patch(item_id:UUID,body:s.OrderPatch,user=USER,db=DB):
    require(user,'admin','engineer','master')
    row=scoped_order(db,user,item_id,True)
    if user['role']=='engineer' and row['created_by']!=user['id']: fail(403,'Изменять можно только свои заявки')
    if row['status'] in ('closed','cancelled','completed'): fail(409,'Заявка завершена')
    data=body.model_dump(exclude_unset=True)
    if not data or any(v is None for k,v in data.items() if k!='cause'): fail(400,'Некорректные поля изменения')
    for key in ('planned_start','planned_end'):
        if key in data and data[key].tzinfo is None: fail(400,'Дата должна содержать часовой пояс')
    return ok(update(db,'work_orders',item_id,data))


@router.delete('/work-orders/{item_id}')
def delete(item_id:UUID,user=USER,db=DB):
    require(user,'admin','engineer','master')
    row=scoped_order(db,user,item_id,True)
    if row['status']!='created': fail(409,'Удаляется только созданная заявка')
    if user['role']=='engineer' and row['created_by']!=user['id']: fail(403,'Удалять можно только свои заявки')
    db.execute('DELETE FROM work_orders WHERE id=%s',(item_id,))
    return ok(message='Заявка удалена')


@router.post('/work-orders/{item_id}/assign')
def assign(item_id:UUID,body:s.Assignment,user=USER,db=DB):
    require(user,'admin','engineer','master')
    row=scoped_order(db,user,item_id,True)
    if row['status'] not in ('created','assigned'): fail(409,'Назначение недоступно в текущем статусе')
    e=scoped_equipment(db,user,row['equipment_id'])
    valid_brigade(db,e,body.brigade_id)
    row=update(db,'work_orders',item_id,{'brigade_id':body.brigade_id,'status':'assigned'})
    if row['schedule_id']: update(db,'schedules',row['schedule_id'],{'brigade_id':body.brigade_id,'status':'assigned'})
    notify(db,row,f'Назначена заявка {row["number"]}')
    return ok(row)


@router.post('/work-orders/{item_id}/start')
def start(item_id:UUID,user=USER,db=DB,actual_start=None):
    require(user,'admin','master','brigade_member')
    require_brigade_leader(db,user)
    row=scoped_order(db,user,item_id,True)
    if row['status']!='assigned': fail(409,'Сначала назначьте бригаду')
    e=scoped_equipment(db,user,row['equipment_id'],True)
    if e['status']=='decommissioned': fail(409,'Оборудование списано')
    if one(db,"SELECT id FROM work_orders WHERE equipment_id=%s AND status IN ('in_progress','awaiting_parts')",(e['id'],)):
        fail(409,'На оборудовании уже выполняются работы')
    started=actual_start or now()
    if started.tzinfo is None or started>now() or started<row['created_at']:
        fail(400,'Некорректное фактическое время начала')
    row=update(db,'work_orders',item_id,{'status':'in_progress','actual_start':started})
    update(db,'equipment',e['id'],{'status':'in_repair','updated_by':user['id']})
    if row['schedule_id']: update(db,'schedules',row['schedule_id'],{'status':'in_progress'})
    notify(db,row,f'Начаты работы по заявке {row["number"]}')
    return ok(row)


@router.post('/work-orders/{item_id}/await-parts')
def wait_parts(item_id:UUID,body:s.Reason,user=USER,db=DB):
    require(user,'admin','master','brigade_member')
    require_brigade_leader(db,user)
    row=scoped_order(db,user,item_id,True)
    if row['status']!='in_progress': fail(409,'Заявка должна быть в работе')
    row=update(db,'work_orders',item_id,{'status':'awaiting_parts'})
    notify(db,row,f'{row["number"]}: ожидание материалов. {body.reason}')
    return ok(row)


@router.post('/work-orders/{item_id}/resume')
def resume(item_id:UUID,user=USER,db=DB):
    require(user,'admin','master','brigade_member')
    require_brigade_leader(db,user)
    row=scoped_order(db,user,item_id,True)
    if row['status']!='awaiting_parts': fail(409,'Заявка не ожидает материалы')
    return ok(update(db,'work_orders',item_id,{'status':'in_progress'}))


def add_usage(db,user,order,usage):
    # INSERT trigger locks stock, snapshots its price and deducts quantity in this transaction.
    if not one(db,'SELECT id FROM materials WHERE id=%s',(usage.material_id,)): fail(400,'Неизвестный материал')
    data=usage.model_dump(); data.update(work_order_id=order['id'],created_by=user['id'],unit_price=0)
    return insert(db,'material_usages',data)


@router.post('/work-orders/{item_id}/materials',status_code=201)
def usage(item_id:UUID,body:s.Usage,user=USER,db=DB):
    require(user,'admin','master','brigade_member')
    require_brigade_leader(db,user)
    row=scoped_order(db,user,item_id,True)
    if row['status']!='in_progress': fail(409,'Списание доступно только во время работ')
    return ok(add_usage(db,user,row,body))


@router.post('/work-orders/{item_id}/complete')
def complete(item_id:UUID,body:s.Completion,user=USER,db=DB):
    require(user,'admin','master','brigade_member')
    require_brigade_leader(db,user)
    row=scoped_order(db,user,item_id,True)
    if row['status']!='in_progress': fail(409,'Заявка должна быть в работе')
    end=body.actual_end or now()
    if end.tzinfo is None or end>now() or end<=row['actual_start']: fail(400,'Некорректное время завершения')
    # Stable lock order reduces deadlocks across orders using multiple materials.
    if len({x.material_id for x in body.materials})!=len(body.materials): fail(400,'Повтор материала в списке')
    for item in sorted(body.materials,key=lambda x:str(x.material_id)): add_usage(db,user,row,item)
    row=update(db,'work_orders',item_id,{'status':'completed','report':body.report,'actual_end':end})
    notify(db,row,f'Заявка {row["number"]} выполнена. Требуется приёмка мастером')
    return ok(row)


@router.post('/work-orders/{item_id}/close')
def close(item_id:UUID,user=USER,db=DB):
    require(user,'admin','master')
    row=scoped_order(db,user,item_id,True)
    if row['status']!='completed': fail(409,'Сначала завершите работы')
    row=update(db,'work_orders',item_id,{'status':'closed'})
    update(db,'equipment',row['equipment_id'],{'status':'active','updated_by':user['id']})
    if row['schedule_id']: update(db,'schedules',row['schedule_id'],{'status':'completed'})
    if row['maintenance_type_id']:
        next_date=one(db,'SELECT next_maintenance_date(%s,%s) d',(row['equipment_id'],row['maintenance_type_id']))['d']
        if next_date:
            db.execute('INSERT INTO schedules(equipment_id,maintenance_type_id,planned_date,brigade_id) VALUES(%s,%s,%s,%s) ON CONFLICT DO NOTHING',
                       (row['equipment_id'],row['maintenance_type_id'],next_date,row['brigade_id']))
    return ok(row)


@router.post('/work-orders/{item_id}/cancel')
def cancel(item_id:UUID,body:s.Reason,user=USER,db=DB):
    require(user,'admin','engineer','master')
    row=scoped_order(db,user,item_id,True)
    if row['status'] not in ('created','assigned') or row['actual_start']: fail(409,'Начатую заявку отменить нельзя')
    if user['role']=='engineer' and row['created_by']!=user['id']: fail(403,'Отменять можно только свои заявки')
    row=update(db,'work_orders',item_id,{'status':'cancelled','cancel_reason':body.reason})
    if row['schedule_id']: update(db,'schedules',row['schedule_id'],{'status':'cancelled','cancel_reason':body.reason})
    notify(db,row,f'Заявка {row["number"]} отменена')
    return ok(row)
