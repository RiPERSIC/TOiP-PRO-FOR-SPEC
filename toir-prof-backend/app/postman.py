import json


EXAMPLES={
 'Login':{'email':'admin@toir-prof.ru','password':'toir2027'},
 'RefreshInput':{'refreshToken':'{{refreshToken}}'},
 'OrderInput':{'equipmentId':'EQ-001','type':'emergency','priority':'high','description':'Требуется замена ремня привода','reason':'Износ ремня'},
 'AssignInput':{'brigadeId':'BR-1'},
 'CompleteInput':{'report':'Ремень заменён; оборудование проверено','materials':[{'materialId':'M-004','quantity':1}]},
 'ReasonInput':{'reason':'Ожидание поставки запасной части'},
 'ExportInput':{'type':'requests','format':'pdf'},
 'ScheduleInput':{'equipmentId':'EQ-001','maintenanceTypeId':'TO-1','plannedDate':'2027-03-10','brigadeId':'BR-1'},
 'UserPatch':{'isActive':True},
 'EquipmentInput':{'name':'Тестовый станок','model':'Модель','workshopId':'WS-1','commissioningDate':'2020-01-01','startDate':'2020-01-01','inventoryNumber':'NEW-EQ-001'},
 'EquipmentPatch':{'manufacturer':'Учебный производитель'},
 'MaintenanceInput':{'name':'Контрольный осмотр','periodicityDays':14,'durationHours':2},
 'MaintenancePatch':{'description':'Уточнённая инструкция'},
 'MaterialInput':{'name':'Тестовый фильтр','unit':'шт','quantity':20,'minQuantity':5,'price':450,'storagePlace':'Склад №1','code':'NEW-MATERIAL'},
 'MaterialPatch':{'price':475},
 'SchedulePatch':{'note':'Уточнённое примечание'},
 'OrderPatch':{'priority':'critical'},
 'UserInput':{'email':'new.user@toir-prof.ru','password':'classroom2027','fullName':'Новый пользователь','role':'master','workshopId':'WS-1'},
 'UsageInput':{'materialId':'M-001','quantity':1,'comment':'Смазка узла'},
}


def generate(spec,root):
    groups={}
    for path,methods in spec['paths'].items():
        if not path.startswith('/api/v1'): continue
        for method,op in methods.items():
            if method not in ('get','post','put','patch','delete'): continue
            tag=op.get('tags',['Other'])[0]; groups.setdefault(tag,[])
            url='{{baseUrl}}'+path.removeprefix('/api/v1')
            for name in ('item_id','equipment_id','entity','token'):
                url=url.replace('{'+name+'}',{'item_id':'{{entityId}}','equipment_id':'EQ-001','entity':'materials','token':'{{exportToken}}'}[name])
            req={'method':method.upper(),'header':[{'key':'Accept','value':'application/json'}], 'url':url}
            body=op.get('requestBody',{}).get('content',{}).get('application/json',{}).get('schema',{})
            if body:
                name=body.get('$ref','').rsplit('/',1)[-1]
                example=EXAMPLES.get(name,body.get('example',{}))
                req['header'].append({'key':'Content-Type','value':'application/json'})
                req['body']={'mode':'raw','raw':json.dumps(example,ensure_ascii=False,indent=2),'options':{'raw':{'language':'json'}}}
            if '/import/' in path:
                req['body']={'mode':'formdata','formdata':[{'key':'file','type':'file','src':None,'description':'Choose examples/materials-import.xlsx or equipment-import.xlsx'}]}
            item={'name':method.upper()+' '+path.removeprefix('/api/v1'),'request':req,'event':[
                {'listen':'test','script':{'type':'text/javascript','exec':[
                    "pm.test('No server error', () => pm.expect(pm.response.code).to.be.below(500));",
                    "if ((pm.response.headers.get('Content-Type') || '').includes('application/json')) {",
                    " const b = pm.response.json(); pm.test('Envelope', () => pm.expect(b).to.have.keys(...(b.success ? ['success','data','message'] : Object.keys(b))));",
                    " if (b.success && b.data && b.data.accessToken) {pm.environment.set('accessToken', b.data.accessToken); pm.environment.set('refreshToken', b.data.refreshToken);}",
                    " if (b.success && b.data && b.data.url) {pm.environment.set('exportToken',b.data.url.split('/').pop());}",
                    " if (b.success && b.data && b.data.id) {pm.environment.set('entityId',b.data.id);}",
                    "}"
                ]}}]}
            groups[tag].append(item)
    collection={'info':{'name':'ТОиР-Проф Backend 1.1','schema':'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},
                'auth':{'type':'bearer','bearer':[{'key':'token','value':'{{accessToken}}','type':'string'}]},
                'item':[{'name':name,'item':items} for name,items in groups.items()]}
    out=root/'api'/'postman'; out.mkdir(parents=True,exist_ok=True)
    (out/'TOIR.postman_collection.json').write_text(json.dumps(collection,ensure_ascii=False,indent=2),encoding='utf-8')
    env={'name':'ТОиР-Проф local','values':[{'key':k,'value':v,'enabled':True} for k,v in {'baseUrl':'http://localhost:8000/api/v1','accessToken':'','refreshToken':'','entityId':'EQ-001','exportToken':''}.items()], '_postman_variable_scope':'environment'}
    (out/'local.postman_environment.json').write_text(json.dumps(env,ensure_ascii=False,indent=2),encoding='utf-8')
