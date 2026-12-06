"""Response schemas and query metadata for the public contract."""
from copy import deepcopy
from . import contract_models as c

S={'type':'string'}; N={'type':'number'}; I={'type':'integer'}; B={'type':'boolean'}
DT={'type':'string','format':'date-time'}


def obj(properties,required=None): return {'type':'object','properties':properties,'required':list(properties) if required is None else required}
def ref(name): return {'$ref':'#/components/schemas/'+name}
def arr(item): return {'type':'array','items':item}
def envelope(item): return obj({'success':{'type':'boolean','const':True},'data':item,'message':S})
def page(item): return obj({'items':arr(item),'total':I,'page':I,'pageSize':I})


def enrich(schema):
    shapes=schema.setdefault('components',{}).setdefault('schemas',{})
    for model in (c.EquipmentInput,c.MaintenanceInput,c.MaterialInput,c.ScheduleInput,c.OrderInput,c.UserInput):
        value=model.model_json_schema(ref_template='#/components/schemas/{model}')
        shapes.update(value.pop('$defs',{})); shapes.setdefault(model.__name__,value)
    def output(name,source,extras,remove=()):
        props=deepcopy(shapes[source]['properties'])
        for key in remove: props.pop(key,None)
        props.update(extras); shapes[name]=obj(props, list(extras))
    output('Equipment','EquipmentInput',{'id':S,'inventoryNumber':S,'createdAt':DT,'updatedAt':DT},('comment',))
    output('MaintenanceType','MaintenanceInput',{'id':S,'periodicityDays':I},())
    output('Material','MaterialInput',{'id':S,'code':S})
    output('ScheduleRow','ScheduleInput',{'id':S,'createdAt':DT,'equipmentName':S,'equipmentModel':S,'equipmentInventoryNumber':S,'workshopId':S,'maintenanceTypeName':S})
    shapes['ScheduleRow']['properties']['status']={'type':'string','enum':['planned','assigned','in_progress','done','overdue','canceled']}
    output('WorkOrder','OrderInput',{'id':S,'number':S,'workshopId':S,'createdById':S,'createdAt':DT,'updatedAt':DT,
           'status':{'type':'string','enum':['created','assigned','in_progress','awaiting_parts','completed','closed','canceled']},
           'actualStart':{'anyOf':[DT,{'type':'null'}]},'actualEnd':{'anyOf':[DT,{'type':'null'}]},'completionReport':S,'downtimeHours':N,'isOverdue':B,
           'equipmentName':S,'equipmentModel':S,'createdByName':S,'brigadeCode':S})
    output('User','UserInput',{'id':S,'createdAt':DT},('password',))
    shapes['Workshop']=obj({'id':S,'shortName':S,'name':S})
    shapes['Brigade']=obj({'id':S,'code':S,'name':S,'specialization':S,'workshopId':{'anyOf':[S,{'type':'null'}]},'isActive':B,
                         'memberIds':arr(S),'members':arr({'type':'object'}),'activeOrders':I,'loadPct':N,'workshopName':S})
    shapes['Error']=obj({'success':{'type':'boolean','const':False},'data':{'type':'null'},'message':S,'error_code':S,'details':{}},['success','data','message','error_code'])
    statusrow=obj({'status':S,'count':I,'pct':N,'avgDays':N})
    sliceitem=obj({'label':S,'value':N})
    downtimeitem=obj({'equipmentId':S,'workshopId':S,'hours':N,'pct':N,'reason':S})
    materialusage=obj({'materialId':S,'name':S,'unit':S,'quantity':N,'cost':N,'budgetPct':N,'workOrderNumbers':arr(S)})
    brigadeeff=obj({'brigadeId':S,'workshopId':{'anyOf':[S,{'type':'null'}]},'completed':I,'avgDays':N,'loadPct':N,'overdue':I,'rating':N})
    schedulecompletion=obj({'maintenanceTypeId':S,'planned':I,'done':I,'pct':N,'overdue':I})
    violation=obj({'id':S,'kind':S,'severity':S,'text':S,'link':S})
    notification=obj({'id':S,'type':S,'title':S,'body':S,'link':S,'isRead':B,'createdAt':DT,'severity':S})
    kpi={key:N for key in ['equipmentTotal','equipmentInRepair','activeWorkOrders','overdueWorkOrders','completedThisMonth','completionRatePct','downtimeHoursMonth','downtimeTrendPct','avgCompletionDays','avgCompletionTrendDays','scheduleCompletionPct','scheduleMonthPlan']}
    dashboard=obj({'kpis':obj(kpi),'equipmentStatus':arr(obj({'status':S,'count':I})),
        'requestsByWorkshop':arr(obj({'workshopId':S,'created':I,'completed':I})),
        'dynamics30d':arr(obj({'date':S,'created':I,'completed':I})),
        'downtimeTop':arr(obj({'equipmentId':S,'label':S,'hours':N})),
        'violations':arr(violation),'recentWorkOrders':arr(ref('WorkOrder'))})
    routes={
      '/auth/login':obj({'accessToken':S,'refreshToken':S,'expiresIn':I,'user':ref('User')}),
      '/auth/refresh':obj({'accessToken':S,'refreshToken':S,'expiresIn':I,'user':ref('User')}),
      '/auth/me':ref('User'),'/auth/logout':{'type':'null'},
      '/equipment/status-summary':arr(obj({'status':S,'count':I})),
      '/dashboard':dashboard,'/analytics/dashboard':dashboard,'/dashboard/violations':arr(violation),
      '/analytics/requests-by-status':arr(statusrow),'/analytics/requests-slices':arr(sliceitem),
      '/analytics/downtime':obj({'dynamics':arr(obj({'date':S,'hours':N})),'top':arr(downtimeitem)}),
      '/analytics/downtime/{equipment_id}':arr(obj({'workOrderNumber':S,'date':DT,'hours':N,'reason':S})),
      '/analytics/materials':arr(materialusage),'/analytics/brigades':arr(brigadeeff),
      '/analytics/schedule-completion':obj({'rows':arr(schedulecompletion),'byWorkshop':arr(obj({'workshopId':S,'planned':I,'done':I,'pct':N})),'calendar':arr(ref('ScheduleRow'))}),
      '/search':obj({'workOrders':arr(ref('WorkOrder')),'equipment':arr(ref('Equipment')),'users':arr(ref('User'))}),
      '/notifications':arr(notification),'/notifications/read-all':obj({'updated':I}),'/notifications/{item_id}/read':notification,
      '/export/report':obj({'url':S,'expiresAt':DT,'filename':S,'mimeType':S,'size':I,'downloadMode':{'const':'binary','type':'string'},'ownerId':S}),
      '/workshops':arr(ref('Workshop')),'/brigades':arr(ref('Brigade')),
      '/integrations/1c/sync':obj({'status':S,'system':S,'sent':I,'received':I,'message':S}),
      '/import/{entity}':obj({'imported':I,'ids':arr(S),'errors':arr({'type':'object'})}),
      '/audit':page({'type':'object'}),
    }
    queries={
      '/equipment':['search','status','workshopId','workshopIds','page','pageSize'],
      '/maintenance-types':['isActive'], '/materials':['search','lowStock'], '/users':['search','role'],
      '/maintenance-schedule':['equipmentId','status','maintenanceTypeId','workshopId','workshopIds','from','to','search','page','pageSize'],
      '/maintenance-schedule/upcoming':['days'],
      '/work-orders':['status','priority','type','equipmentId','brigadeId','workshopId','workshopIds','createdById','from','to','overdue','search','sort','order','page','pageSize'],
    }
    analyticsqueries=['period','from','to','workshopId','workshopIds','type','workOrderType','equipmentId']
    for path,methods in schema['paths'].items():
        relative=path.removeprefix('/api/v1')
        for method,op in methods.items():
            if not isinstance(op,dict) or method=='parameters': continue
            data=routes.get(relative)
            if data is None:
                entity=next((x for x in ('equipment','work-orders','maintenance-schedule','maintenance-types','materials','users') if relative=='/'+x or relative.startswith('/'+x+'/')),None)
                names={'equipment':'Equipment','work-orders':'WorkOrder','maintenance-schedule':'ScheduleRow','maintenance-types':'MaintenanceType','materials':'Material','users':'User'}
                data=ref(names[entity]) if entity else {'type':'object'}
                if method=='delete': data=obj({'id':S}) if entity!='maintenance-types' else ref('MaintenanceType')
                elif method=='get':
                    if relative=='/'+str(entity): data=page(data) if entity in ('equipment','work-orders','maintenance-schedule') else arr(data)
                    elif relative in ('/maintenance-schedule/upcoming','/maintenance-schedule/overdue'): data=arr(ref('ScheduleRow'))
                    elif relative=='/equipment/{item_id}': data=obj({'equipment':ref('Equipment'),'workshop':ref('Workshop'),'history':arr({'type':'object'}),'workOrders':arr(ref('WorkOrder')),'schedule':arr(ref('ScheduleRow')),'totalDowntimeHours':N})
                    elif relative=='/work-orders/{item_id}': data=obj({'workOrder':ref('WorkOrder'),'timeline':arr({'type':'object'}),'materials':arr({'type':'object'}),'equipment':ref('Equipment'),'brigade':{'anyOf':[ref('Brigade'),{'type':'null'}]},'createdBy':{'type':'object'}})
            for code,response in op.get('responses',{}).items():
                if code.startswith('2'):
                    response['content']={'application/json':{'schema':envelope(data)}}
            for code in ('400','401','403','404','409','429','500'):
                op.setdefault('responses',{})[code]={'description':{'400':'Validation error','401':'Unauthorized','403':'Forbidden','404':'Not found','409':'Conflict','429':'Rate limit; Retry-After header','500':'Internal error'}[code],
                     'content':{'application/json':{'schema':ref('Error')}}}
            op.get('responses',{}).pop('422',None)
            if method=='get':
                params=queries.get(relative,analyticsqueries if relative.startswith('/analytics/') and relative!='/analytics/dashboard' else [])
                if relative=='/analytics/requests-slices': params=params+['group']
                if relative=='/analytics/materials': params=params+['materialId']
                existing={p['name'] for p in op.get('parameters',[])}
                for param in params:
                    if param not in existing:
                        prop={'type':'integer','minimum':1,'maximum':200} if param in ('page','pageSize','days') else S
                        op.setdefault('parameters',[]).append({'name':param,'in':'query','required':False,'schema':prop})
            if method=='post' and relative in ('/work-orders','/equipment','/materials','/maintenance-schedule','/export/report') or (method=='post' and relative.endswith(('/complete','/create-request'))):
                op.setdefault('parameters',[]).append({'name':'Idempotency-Key','in':'header','required':False,'schema':{'type':'string','maxLength':128},'description':'Повтор с тем же ключом и телом возвращает сохранённый результат; срок хранения 7 дней.'})
            if relative=='/export/file/{token}':
                op['responses']['200']={'description':'Binary file, 15-second capability URL', 'content':{mime:{'schema':{'type':'string','format':'binary'}} for mime in ('application/pdf','text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}}
