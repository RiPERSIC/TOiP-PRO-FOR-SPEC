from collections import Counter,defaultdict
from datetime import datetime,date,time,timedelta,timezone
from zoneinfo import ZoneInfo
from fastapi import APIRouter,Request
from .db import one,many
from .errors import ok,fail
from .security import DB,USER,now,equipment_scope,order_scope,scoped_equipment
from .wire import wire

router=APIRouter(tags=['Dashboard and analytics'])
TZ=ZoneInfo('Europe/Moscow')
STATES=['created','assigned','in_progress','awaiting_parts','completed','closed','canceled']
ACTIVE={'created','assigned','in_progress','awaiting_parts'}
MAX_ROWS=50000


def parse_boundary(value,end=False):
    try:
        if len(value)==10:
            d=date.fromisoformat(value)
            return datetime.combine(d+timedelta(days=int(end)),time.min,TZ)
        d=datetime.fromisoformat(value.replace('Z','+00:00'))
        if d.tzinfo is None: fail(400,'Дата со временем должна содержать часовой пояс')
        return d+timedelta(microseconds=int(end))
    except ValueError: fail(400,'Некорректная дата')


def period(request,default='month'):
    today=now().astimezone(TZ).date(); kind=request.query_params.get('period',default)
    if kind=='day': begin=today; finish=today+timedelta(days=1)
    elif kind=='week': begin=today-timedelta(days=6); finish=today+timedelta(days=1)
    elif kind=='month':
        begin=today.replace(day=1); finish=(begin.replace(day=28)+timedelta(days=4)).replace(day=1)
    elif kind=='quarter':
        month=((today.month-1)//3)*3+1; begin=date(today.year,month,1)
        finish=date(today.year+int(month==10),(month+2)%12+1,1)
    elif kind=='year': begin=date(today.year,1,1); finish=date(today.year+1,1,1)
    else: fail(400,'Некорректный period')
    start=parse_boundary(request.query_params['from']) if request.query_params.get('from') else datetime.combine(begin,time.min,TZ)
    end=parse_boundary(request.query_params['to'],True) if request.query_params.get('to') else datetime.combine(finish,time.min,TZ)
    if end<=start or end-start>timedelta(days=1097): fail(400,'Период: начало раньше конца; максимум 3 года')
    return start,end


def bounded(db,sql,args=()):
    rows=many(db,sql+f' LIMIT {MAX_ROWS+1}',args)
    if len(rows)>MAX_ROWS: fail(400,'Слишком большой отчёт. Уменьшите период или выберите цех')
    return rows


def dataset(request,user,db):
    from .public import workshop_filter,add_csv
    scope,args=equipment_scope(user); where=f'e.deleted_at IS NULL AND {scope}'
    where=workshop_filter(request,where,args)
    eq=bounded(db,'SELECT e.* FROM equipment e WHERE '+where+' ORDER BY e.id',args)
    ids=[x['id'] for x in eq]
    scope,args=order_scope(user)
    where=f'e.id=ANY(%s) AND {scope}'; args=[ids,*args]
    kind=request.query_params.get('workOrderType') or request.query_params.get('type')
    if kind and kind!='all': where=add_csv(where,args,'w.type',kind,('planned','current','emergency'))
    where=add_csv(where,args,'w.equipment_id',request.query_params.get('equipmentId'))
    orders=bounded(db,'SELECT w.*,e.workshop_id,e.name equipment_name,e.model equipment_model FROM work_orders w JOIN equipment e ON e.id=w.equipment_id WHERE '+where+' ORDER BY w.id',args)
    schedules=bounded(db,'SELECT sc.*,e.workshop_id,mt.period_days FROM schedules sc JOIN equipment e ON e.id=sc.equipment_id JOIN maintenance_types mt ON mt.id=sc.maintenance_type_id WHERE e.id=ANY(%s)'+(' AND sc.brigade_id=%s' if user['role']=='brigade_member' else '')+' ORDER BY sc.planned_date,sc.id',[ids,user['brigade_id']] if user['role']=='brigade_member' else [ids])
    return eq,orders,schedules


def inside(value,start,end): return value is not None and start<=value<end


def average(values):
    values=list(values)
    return sum(values)/len(values) if values else 0


def pct(n,d): return round(n/d*100,2) if d else 0


def duration(order,start=None,end=None):
    if not order['actual_start']: return 0
    left=order['actual_start']; right=order['actual_end'] or now()
    if start: left=max(left,start)
    if end: right=min(right,end)
    return max(0,(right-left).total_seconds()/3600)


def merged_hours(spans):
    total=0; last=None
    for left,right in sorted(spans):
        if right<=left: continue
        if last is None: last=[left,right]
        elif left<=last[1]: last[1]=max(last[1],right)
        else: total+=(last[1]-last[0]).total_seconds()/3600; last=[left,right]
    if last: total+=(last[1]-last[0]).total_seconds()/3600
    return total


def violations_data(eq,orders,schedules):
    result=[]; current=now()
    for w in orders:
        if w['status'] in ACTIVE and w['planned_end']<current:
            result.append({'id':'order-'+w['id'],'kind':'overdue_request','severity':'critical','text':f'Просрочена заявка {w["number"]}','link':'/work-orders/'+w['id']})
        elif w['status'] in ACTIVE and w['planned_end']<current+timedelta(days=1):
            result.append({'id':'due-'+w['id'],'kind':'expiring_request','severity':'warning','text':f'Истекает срок заявки {w["number"]}','link':'/work-orders/'+w['id']})
    for sc in schedules:
        if sc['status'] not in ('completed','cancelled') and sc['planned_date']<current.astimezone(TZ).date():
            result.append({'id':'schedule-'+sc['id'],'kind':'overdue_maintenance','severity':'critical','text':f'Просрочено ТО {sc["equipment_id"]} на {sc["planned_date"]}','link':'/maintenance-schedule'})
    seen=set(); eqmap={e['id']:e for e in eq}
    for sc in schedules:
        key=(sc['equipment_id'],sc['maintenance_type_id']); e=eqmap[sc['equipment_id']]
        if key in seen or not sc['period_days'] or e['status']=='decommissioned': continue
        seen.add(key)
        done=[w['actual_end'].astimezone(TZ).date() for w in orders if w['equipment_id']==key[0] and w['maintenance_type_id']==key[1] and w['actual_end']]
        last=max(done) if done else e['commissioned_on']
        if last+timedelta(days=sc['period_days'])<current.astimezone(TZ).date():
            result.append({'id':'interval-'+key[0]+'-'+key[1],'kind':'interval_exceeded','severity':'warning',
                           'text':f'Превышен интервал {key[1]} для {e["inventory_number"]}','link':'/equipment/'+e['id']})
    return sorted(result,key=lambda x:(x['severity']!='critical',x['id']))


@router.get('/dashboard/violations')
def violations(request:Request,user=USER,db=DB): return ok(violations_data(*dataset(request,user,db)))


@router.get('/dashboard')
@router.get('/analytics/dashboard')
def dashboard(request:Request,user=USER,db=DB):
    eq,orders,schedules=dataset(request,user,db)
    current=now().astimezone(TZ); start=datetime(current.year,current.month,1,tzinfo=TZ)
    prev_end=start; prev_start=(start-timedelta(days=1)).replace(day=1)
    completed=[x for x in orders if inside(x['actual_end'],start,current)]
    previous=[x for x in orders if inside(x['actual_end'],prev_start,prev_end)]
    avg=average((x['actual_end']-(x['actual_start'] or x['created_at'])).total_seconds()/86400 for x in completed)
    prev_avg=average((x['actual_end']-(x['actual_start'] or x['created_at'])).total_seconds()/86400 for x in previous)
    grouped=defaultdict(list); prev_grouped=defaultdict(list)
    for w in orders:
        if w['actual_start']:
            grouped[w['equipment_id']].append((max(w['actual_start'],start),min(w['actual_end'] or current,current)))
            prev_grouped[w['equipment_id']].append((max(w['actual_start'],prev_start),min(w['actual_end'] or current,prev_end)))
    hours={k:merged_hours(v) for k,v in grouped.items()}; total=sum(hours.values()); prev_total=sum(merged_hours(v) for v in prev_grouped.values())
    plan=[x for x in schedules if x['planned_date'].year==current.year and x['planned_date'].month==current.month and x['status']!='cancelled']
    created=[x for x in orders if inside(x['created_at'],start,current)]
    due=[x for x in schedules if x['planned_date']<=current.date() and x['status']!='cancelled']
    kpis={'equipmentTotal':len(eq),'equipmentInRepair':sum(x['status']=='in_repair' for x in eq),
          'activeWorkOrders':sum(x['status'] in ACTIVE for x in orders),'overdueWorkOrders':sum(x['status'] in ACTIVE and x['planned_end']<current for x in orders),
          'completedThisMonth':len(completed),'completionRatePct':min(100,pct(len(completed),len(created))),
          'downtimeHoursMonth':round(total,3),'downtimeTrendPct':round((total-prev_total)/prev_total*100,2) if prev_total else 0,
          'avgCompletionDays':round(avg,3),'avgCompletionTrendDays':round(avg-prev_avg,3),
          'scheduleCompletionPct':pct(sum(x['status']=='completed' for x in due),len(due)),'scheduleMonthPlan':len(plan)}
    workshops=sorted({x['workshop_id'] for x in eq})
    byshop=[{'workshopId':ws,'created':sum(x['workshop_id']==ws for x in created),'completed':sum(x['workshop_id']==ws for x in completed)} for ws in workshops]
    days=[current.date()-timedelta(days=i) for i in range(29,-1,-1)]
    dynamics=[{'date':str(day),'created':sum(x['created_at'].astimezone(TZ).date()==day for x in orders),'completed':sum(x['actual_end'] is not None and x['actual_end'].astimezone(TZ).date()==day for x in orders)} for day in days]
    names={x['id']:x['name'] for x in eq}
    top=[{'equipmentId':k,'label':names[k],'hours':round(v,3)} for k,v in sorted(hours.items(),key=lambda x:-x[1]) if v>0][:5]
    return ok({'kpis':kpis,'equipmentStatus':[{'status':x,'count':sum(wire(e,'equipment')['status']==x for e in eq)} for x in ('active','repair','idle','decommissioned')],
               'requestsByWorkshop':byshop,'dynamics30d':dynamics,'downtimeTop':top,'violations':violations_data(eq,orders,schedules),
               'recentWorkOrders':[wire(x,'order') for x in sorted(orders,key=lambda x:x['created_at'],reverse=True)[:10]]})


@router.get('/analytics/requests-by-status')
def request_status(request:Request,user=USER,db=DB):
    start,end=period(request); orders=[x for x in dataset(request,user,db)[1] if inside(x['created_at'],start,end)]
    result=[]
    for state in STATES:
        rows=[x for x in orders if wire(x,'order')['status']==state]
        result.append({'status':state,'count':len(rows),'pct':pct(len(rows),len(orders)),
                       'avgDays':round(average(max(0,((x['actual_end'] or now())-(x['actual_start'] or x['created_at'])).total_seconds()/86400) for x in rows),3)})
    return ok(result)


TYPE_LABELS={'planned':'Плановая','emergency':'Аварийная','current':'Текущая'}
PRIORITY_LABELS={'low':'Низкий','medium':'Средний','high':'Высокий','critical':'Критический'}
MAX_DYNAMICS_DAYS=120


@router.get('/analytics/requests-slices')
def request_slices(request:Request,user=USER,db=DB):
    group=request.query_params.get('group','type')
    if group not in ('type','priority'): fail(400,'group: type или priority')
    start,end=period(request); rows=[x for x in dataset(request,user,db)[1] if inside(x['created_at'],start,end)]
    labels=TYPE_LABELS if group=='type' else PRIORITY_LABELS
    return ok([{'label':labels[k],'value':sum(x[group]==k for x in rows)} for k in labels])


@router.get('/analytics/downtime')
def downtime(request:Request,user=USER,db=DB):
    start,end=period(request); eq,orders,_=dataset(request,user,db)
    grouped=defaultdict(list); reasons=defaultdict(Counter)
    for w in orders:
        if duration(w,start,end)>0:
            grouped[w['equipment_id']].append((max(w['actual_start'],start),min(w['actual_end'] or now(),end)))
            reasons[w['equipment_id']][w['cause'] or w['type']]+=duration(w,start,end)
    hours={k:merged_hours(v) for k,v in grouped.items()}; total=sum(hours.values()); lookup={x['id']:x for x in eq}
    top=[{'equipmentId':k,'workshopId':lookup[k]['workshop_id'],'hours':round(v,3),'pct':pct(v,total),'reason':reasons[k].most_common(1)[0][0]} for k,v in sorted(hours.items(),key=lambda x:-x[1])][:10]
    days=[]; day=start.astimezone(TZ).date()
    while datetime.combine(day,time.min,TZ)<end and len(days)<MAX_DYNAMICS_DAYS:
        left=max(start,datetime.combine(day,time.min,TZ)); right=min(end,datetime.combine(day+timedelta(days=1),time.min,TZ))
        dayhours=sum(merged_hours([(max(a,left),min(b,right)) for a,b in spans]) for spans in grouped.values())
        days.append({'date':str(day),'hours':round(dayhours,3)}); day+=timedelta(days=1)
    return ok({'dynamics':days,'top':top})


@router.get('/analytics/downtime/{equipment_id}')
def downtime_detail(equipment_id:str,request:Request,user=USER,db=DB):
    scoped_equipment(db,user,equipment_id); start,end=period(request,'year')
    orders=dataset(request,user,db)[1]
    return ok([{'workOrderNumber':x['number'],'date':x['actual_start'],'hours':round(duration(x,start,end),3),'reason':x['cause'] or x['type']}
               for x in sorted(orders,key=lambda w:w['actual_start'] or w['created_at'],reverse=True) if x['equipment_id']==equipment_id and duration(x,start,end)>0])


@router.get('/analytics/materials')
def materials(request:Request,user=USER,db=DB):
    start,end=period(request,'year'); orders=dataset(request,user,db)[1]
    ids=[x['id'] for x in orders]; args=[ids,start,end]
    where='u.work_order_id=ANY(%s) AND u.created_at>=%s AND u.created_at<%s'
    if request.query_params.get('materialId'): where+=' AND m.id=%s'; args.append(request.query_params['materialId'])
    rows=many(db,'SELECT m.id,m.name,m.unit,sum(u.quantity) quantity,sum(u.quantity*u.unit_price) cost,array_agg(DISTINCT w.number ORDER BY w.number) numbers FROM material_usages u JOIN materials m ON m.id=u.material_id JOIN work_orders w ON w.id=u.work_order_id WHERE '+where+' GROUP BY m.id ORDER BY cost DESC,m.id',args)
    total=sum(x['cost'] for x in rows)
    return ok([{'materialId':x['id'],'name':x['name'],'unit':x['unit'],'quantity':float(x['quantity']),'cost':float(x['cost']),
                'budgetPct':pct(x['cost'],total),'workOrderNumbers':x['numbers']} for x in rows])


@router.get('/analytics/schedule-completion')
def schedule_completion(request:Request,user=USER,db=DB):
    start,end=period(request,'year'); _,_,schedules=dataset(request,user,db)
    rows=[x for x in schedules if start.astimezone(TZ).date()<=x['planned_date']<end.astimezone(TZ).date() and x['status']!='cancelled']
    today=now().astimezone(TZ).date()
    def summary(items,key,value):
        selected=[x for x in items if x[key]==value]; done=sum(x['status']=='completed' for x in selected)
        return {'planned':len(selected),'done':done,'pct':pct(done,len(selected)),'overdue':sum(x['status']!='completed' and x['planned_date']<today for x in selected)}
    types=many(db,'SELECT id FROM maintenance_types ORDER BY code')
    result=[dict(maintenanceTypeId=t['id'],**summary(rows,'maintenance_type_id',t['id'])) for t in types]
    byworkshop=[dict(workshopId=ws,**summary(rows,'workshop_id',ws)) for ws in sorted({x['workshop_id'] for x in schedules})]
    return ok({'rows':result,'byWorkshop':byworkshop,'calendar':[wire(x,'schedule') for x in rows]})


@router.get('/analytics/brigades')
def brigades(request:Request,user=USER,db=DB):
    start,end=period(request,'year'); eq,orders,_=dataset(request,user,db)
    ws=list({x['workshop_id'] for x in eq})
    rows=many(db,'SELECT * FROM brigades WHERE active AND (workshop_id=ANY(%s) OR workshop_id IS NULL) ORDER BY id',[ws])
    if user['role']=='brigade_member': rows=[x for x in rows if x['id']==user['brigade_id']]
    result=[]
    for b in rows:
        selected=[x for x in orders if x['brigade_id']==b['id']]
        done=[x for x in selected if inside(x['actual_end'],start,end)]
        active=[x for x in selected if x['status'] in ACTIVE]
        avg=average((x['actual_end']-x['actual_start']).total_seconds()/86400 for x in done)
        overdue=sum(x['planned_end']<now() for x in active)
        result.append({'brigadeId':b['id'],'workshopId':b['workshop_id'],'completed':len(done),'avgDays':round(avg,3),
                       'loadPct':min(100,len(active)*20),'overdue':overdue,'rating':round(max(0,min(5,5-overdue*0.5-max(0,avg-2)*0.2)),1)})
    return ok(result)
