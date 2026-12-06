import csv
import io
import re
import secrets
from datetime import date,datetime,timedelta
from pathlib import Path
from urllib.parse import quote
from zoneinfo import ZoneInfo
from zipfile import ZipFile,BadZipFile
from fastapi import APIRouter,Request,UploadFile,File,HTTPException
from fastapi.responses import Response
from pydantic import ValidationError
from psycopg import Error as PgError
from openpyxl import Workbook,load_workbook
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate,Table,TableStyle,Paragraph,Spacer
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet,ParagraphStyle
from reportlab.lib.pagesizes import A4,landscape
from xml.sax.saxutils import escape
from . import contract_models as c,public,analytics
from .db import one,many,insert
from .security import DB,USER,require,scoped_equipment,scoped_order,digest,now
from .errors import ok,fail
from .config import settings
from .wire import wire
from .idempotency import idempotent

router=APIRouter(tags=['Exports, imports and integrations'])
FONT=Path(__file__).resolve().parents[1]/'assets'/'NotoSans-Regular.ttf'
TZ=ZoneInfo('Europe/Moscow')

TYPE_TITLES={
 'requests':'Реестр заявок','downtime':'Простои оборудования','materials':'Расход материалов',
 'schedule':'Выполнение графика ТО','brigades':'Эффективность бригад','equipment':'Карточка оборудования',
 'work_order':'Карточка заявки','workshop':'Сводный отчёт по цеху',
}
COLUMN_LABELS={
 'id':'ID','number':'Номер','equipmentId':'Код оборудования','equipmentName':'Оборудование',
 'equipmentInventoryNumber':'Инв. № оборудования','maintenanceTypeId':'Код вида ТО','maintenanceTypeName':'Вид ТО',
 'scheduleEntryId':'Запись графика','createdById':'Создал','createdByName':'Создал','workshopId':'Цех',
 'brigadeId':'Код бригады','brigadeCode':'Бригада','materialId':'Код материала','name':'Наименование',
 'materialName':'Материал','unit':'Ед. изм.','quantity':'Количество','cost':'Стоимость, ₽','budgetPct':'Доля, %',
 'workOrderNumbers':'Заявки','type':'Тип','priority':'Приоритет','status':'Статус','description':'Описание',
 'reason':'Причина','createdAt':'Создана','plannedStart':'План начала','plannedEnd':'План окончания',
 'actualStart':'Фактическое начало','actualEnd':'Фактическое окончание','completionReport':'Отчёт о работах',
 'downtimeHours':'Простой, ч','isOverdue':'Просрочена','updatedAt':'Обновлена','plannedDate':'Плановая дата',
 'note':'Примечание','inventoryNumber':'Инв. №','model':'Модель','commissioningDate':'Дата ввода',
 'manufacturer':'Производитель','location':'Расположение','factoryNumber':'Заводской №',
 'serialNumber':'Заводской №','startDate':'Дата начала','warrantyUntil':'Гарантия до','passportUrl':'Паспорт',
 'completed':'Выполнено','avgDays':'Среднее, дн.','loadPct':'Загрузка, %','overdue':'Просрочено',
 'rating':'Рейтинг','hours':'Часы','periodDays':'Периодичность, дн.','durationHours':'Длительность, ч',
 'cancelReason':'Причина отмены','equipmentModel':'Модель оборудования','periodicityDays':'Периодичность, дн.',
 'isActive':'Активно','storagePlace':'Место хранения','priceAtWriteOff':'Цена при списании',
 'writtenOffById':'Списал','decommissionedOn':'Дата вывода','workshopName':'Цех','brigadeName':'Бригада',
 'updatedBy':'Изменил','createdBy':'Создал','metric':'Показатель','value':'Значение',
}
WORKSHOP_METRICS={
 'orders_created':'Создано заявок','orders_completed':'Выполнено заявок','orders_overdue':'Просрочено заявок',
 'equipment_count':'Единиц оборудования','downtime_hours':'Простои, ч','average_completion_hours':'Среднее выполнение, ч',
 'top_materials':'Основные материалы','failure_causes':'Причины отказов','equipment_by_status':'Оборудование по статусам',
}
PREFERRED_COLUMNS={
 'requests':['number','equipmentId','workshopId','type','priority','status','description','reason','brigadeId',
             'createdAt','plannedStart','plannedEnd','actualStart','actualEnd','downtimeHours','completionReport'],
 'work_order':['number','equipmentId','workshopId','type','priority','status','description','reason','brigadeId',
               'createdAt','plannedStart','plannedEnd','actualStart','actualEnd','downtimeHours','completionReport'],
 'downtime':['equipmentId','equipmentName','workshopId','hours'],
 'materials':['materialId','name','unit','quantity','cost','budgetPct','workOrderNumbers'],
 'schedule':['id','equipmentId','maintenanceTypeId','brigadeId','plannedDate','status','note'],
 'brigades':['brigadeId','workshopId','completed','avgDays','loadPct','overdue','rating'],
 'equipment':['inventoryNumber','name','model','workshopId','status','commissioningDate','manufacturer','location'],
}
VALUE_LABELS={
 'status':{'created':'Создана','assigned':'Назначена','in_progress':'В работе','awaiting_parts':'Ожидает материалов',
           'completed':'Выполнена','closed':'Закрыта','canceled':'Отменена','planned':'Запланировано',
           'done':'Выполнено','active':'В работе','repair':'В ремонте','in_repair':'В ремонте','idle':'В простое',
           'decommissioned':'Выведено',
           'overdue':'Просрочено'},
 'priority':{'low':'Низкий','medium':'Средний','high':'Высокий','critical':'Критический'},
 'type':{'planned':'Плановая','current':'Текущая','emergency':'Аварийная'},
 'severity':{'info':'Информация','warning':'Предупреждение','critical':'Критично'},
}


def display_value(key,value):
    if value is None: return ''
    if isinstance(value,datetime):
        return value.astimezone(TZ).strftime('%d.%m.%Y %H:%M')
    if isinstance(value,date):
        return value.strftime('%d.%m.%Y')
    if isinstance(value,str):
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}',value):
            year,month,day=value.split('-'); return f'{day}.{month}.{year}'
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}T[0-9:.]+(?:Z|[+-]\d{2}:?\d{2})',value):
            try:
                return datetime.fromisoformat(value.replace('Z','+00:00')).astimezone(TZ).strftime('%d.%m.%Y %H:%M')
            except ValueError: pass
    if key in VALUE_LABELS and value in VALUE_LABELS[key]: return VALUE_LABELS[key][value]
    return value


def metric_text(value):
    if value is None: return ''
    if isinstance(value,dict):
        parts=[]
        for k,v in value.items():
            label=VALUE_LABELS.get('status',{}).get(k) or COLUMN_LABELS.get(k,k)
            parts.append(f'{label}: {metric_text(v)}')
        return '; '.join(parts)
    if isinstance(value,list):
        if not value: return 'Нет данных'
        parts=[]
        for item in value:
            if isinstance(item,dict) and 'name' in item and 'quantity' in item:
                text=f"{item['name']} — {metric_text(item['quantity'])} {item.get('unit') or ''}".strip()
                if item.get('cost') not in (None,''): text+=f" ({metric_text(item['cost'])} ₽)"
            elif isinstance(item,dict) and 'cause' in item and 'count' in item:
                text=f"{item['cause']} — {metric_text(item['count'])}"
            elif isinstance(item,dict):
                text='; '.join(f'{COLUMN_LABELS.get(k,k)}: {metric_text(v)}' for k,v in item.items())
            else: text=metric_text(item)
            parts.append(text)
        return '; '.join(parts)
    if isinstance(value,float): return f'{value:.3f}'.rstrip('0').rstrip('.')
    return str(value)


def workshop_rows(result):
    order=[k for k in WORKSHOP_METRICS if k in result]+[k for k in result if k not in WORKSHOP_METRICS]
    return [{'metric':WORKSHOP_METRICS.get(k,k),'value':metric_text(result.get(k))} for k in order]


def localize_rows(rows,type_key):
    present=list(dict.fromkeys(k for row in rows for k in row))
    preferred=[k for k in PREFERRED_COLUMNS.get(type_key,[]) if k in present]
    columns=preferred+[k for k in present if k not in preferred]
    labels={}
    for key in columns:
        label=COLUMN_LABELS.get(key,key)
        while label in labels.values(): label=label+' ('+key+')'
        labels[key]=label
    return [{labels[key]:display_value(key,row.get(key)) for key in columns} for row in rows]


def tabular(value):
    if isinstance(value,(list,dict)):
        import json
        return json.dumps(value,ensure_ascii=False,default=str)
    if value is None: return ''
    return str(value)


def safe_cell(value):
    if isinstance(value,(int,float)): return value
    value=tabular(value)
    return "'"+value if value.startswith(('=','+','-','@','\t','\r','\n')) else value


def render(rows,kind,title,type_key=''):
    if len(rows)>5000: fail(400,'Экспорт ограничен 5000 строками; уменьшите период')
    rows=localize_rows(rows,type_key) if rows else []
    columns=list(dict.fromkeys(k for row in rows for k in row)) or ['Результат']
    if kind=='csv':
        stream=io.StringIO(newline=''); writer=csv.writer(stream,delimiter=';')
        writer.writerow(columns)
        writer.writerows([[safe_cell(row.get(k)) for k in columns] for row in rows])
        return ('\ufeff'+stream.getvalue()).encode('utf-8'),'text/csv; charset=utf-8'
    if kind=='xlsx':
        wb=Workbook(); ws=wb.active; ws.title='Отчёт'; ws.append(columns)
        for row in rows: ws.append([safe_cell(row.get(k)) for k in columns])
        from openpyxl.styles import Font,PatternFill
        for cell in ws[1]: cell.font=Font(bold=True,color='FFFFFF'); cell.fill=PatternFill('solid',fgColor='183B56')
        for col in ws.columns: ws.column_dimensions[col[0].column_letter].width=min(60,max(16,max(len(str(c.value or '')) for c in col)+2))
        ws.freeze_panes='A2'; ws.auto_filter.ref=ws.dimensions
        stream=io.BytesIO(); wb.save(stream)
        return stream.getvalue(),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    font=Path(settings.pdf_font) if Path(settings.pdf_font).is_file() else FONT
    if not font.is_file(): fail(500,'Не найден шрифт PDF')
    if 'ToirSans' not in pdfmetrics.getRegisteredFontNames(): pdfmetrics.registerFont(TTFont('ToirSans',str(font)))
    stream=io.BytesIO(); page=landscape(A4)
    doc=SimpleDocTemplate(stream,pagesize=page,rightMargin=24,leftMargin=24,topMargin=24,bottomMargin=30)
    style=ParagraphStyle('Toir',fontName='ToirSans',fontSize=7,leading=10,wordWrap='CJK')
    title_style=ParagraphStyle('ToirTitle',parent=style,fontSize=15,leading=20,spaceAfter=12)
    flow=[Paragraph(escape(title),title_style),Paragraph(escape('Сформировано: '+datetime.now(TZ).strftime('%d.%m.%Y %H:%M')+' (МСК)'),style),Spacer(1,12)]
    # Split wide datasets into groups of six columns, repeating the first identifier column.
    groups=[columns] if len(columns)<=6 else [[columns[0],*columns[i:i+5]] for i in range(1,len(columns),5)]
    for group in groups:
        matrix=[[Paragraph(escape(str(k)),style) for k in group]]
        for row in rows:
            matrix.append([Paragraph(escape(tabular(row.get(k)))[:3000],style) for k in group])
        if not rows: matrix.append([Paragraph('Нет данных' if i==0 else '',style) for i in range(len(group))])
        table=Table(matrix,colWidths=[(page[0]-48)/len(group)]*len(group),repeatRows=1,hAlign='LEFT')
        table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#DDE8F0')),('GRID',(0,0),(-1,-1),0.25,colors.HexColor('#BBBBBB')),('VALIGN',(0,0),(-1,-1),'TOP'),('TOPPADDING',(0,0),(-1,-1),5),('BOTTOMPADDING',(0,0),(-1,-1),5)]))
        flow += [table,Spacer(1,16)]
    def page_footer(canvas,document):
        canvas.setFont('ToirSans',8); canvas.drawRightString(page[0]-24,15,str(document.page))
    doc.build(flow,onFirstPage=page_footer,onLaterPages=page_footer)
    return stream.getvalue(),'application/pdf'


def report_request(request,body):
    from starlette.requests import Request as SRequest
    from urllib.parse import urlencode
    params=dict(request.query_params)
    if body.from_: params['from']=body.from_
    if body.to: params['to']=body.to
    if body.workshopId: params['workshopId']=body.workshopId
    params.setdefault('period','year')
    scope=dict(request.scope); scope['query_string']=urlencode(params).encode()
    return SRequest(scope)


def export_rows(request,body,user,db):
    req=report_request(request,body); start,end=analytics.period(req,'year')
    if body.workshopId:
        if not one(db,'SELECT id FROM workshops WHERE id=%s',(body.workshopId,)): fail(400,'Цех не найден')
        if user['role']=='master' and body.workshopId!=user['workshop_id']: fail(403,'Чужой цех')
    if body.type=='equipment':
        if not body.entityId: fail(400,'entityId обязателен')
        return [wire(scoped_equipment(db,user,body.entityId),'equipment')]
    if body.type=='work_order':
        if not body.entityId: fail(400,'entityId обязателен')
        return [public.order_row(db,scoped_order(db,user,body.entityId))]
    if body.type=='materials': return analytics.materials(req,user,db)['data']
    if body.type=='brigades': return analytics.brigades(req,user,db)['data']
    if body.type=='schedule': return analytics.schedule_completion(req,user,db)['data']['calendar']
    if body.type=='downtime':
        eq,orders,_=analytics.dataset(req,user,db); rows=[]
        for e in eq:
            spans=[(max(w['actual_start'],start),min(w['actual_end'] or now(),end)) for w in orders if w['equipment_id']==e['id'] and w['actual_start']]
            hours=analytics.merged_hours(spans)
            if hours: rows.append({'equipmentId':e['id'],'equipmentName':e['name'],'workshopId':e['workshop_id'],'hours':round(hours,3)})
        return rows
    if body.type=='workshop':
        if user['role']=='brigade_member': fail(403,'Сводный отчёт по цеху недоступен бригаде')
        workshop=body.workshopId or user['workshop_id']
        if not workshop: fail(400,'workshopId обязателен')
        return workshop_rows(one(db,'CALL workshop_report(%s,%s,%s,NULL)',(workshop,start,end))['result'])
    rows=[wire(x,'order') for x in analytics.dataset(req,user,db)[1] if analytics.inside(x['created_at'],start,end)]
    return rows


@router.post('/export/report',status_code=201)
@idempotent
def export_report(body:c.ExportInput,request:Request,user=USER,db=DB):
    rows=export_rows(request,body,user,db)
    title=TYPE_TITLES.get(body.type,'Отчёт по заявкам')
    content,mime=render(rows,body.format,'ТОиР-Проф — '+title,body.type)
    token=secrets.token_urlsafe(32); expires=now()+timedelta(seconds=15)
    name=f'{body.type}_{now().date()}.{body.format}'
    insert(db,'export_files',{'owner_id':user['id'],'token_hash':digest(token),'content':content,'filename':name,'media_type':mime,'expires_at':expires})
    # Public capability URL: random signed-by-possession token, 15s TTL, no personal identifiers.
    base=request.url.path.rsplit('/export/report',1)[0]
    return ok({'url':base+'/export/file/'+token,'expiresAt':expires,'filename':name,'mimeType':mime,'size':len(content),
               'downloadMode':'binary','ownerId':user['id']})


@router.get('/export/file/{token}')
def export_file(token:str,db=DB):
    if len(token)>100: fail(404,'Ссылка недействительна или истекла')
    row=one(db,'SELECT * FROM export_files WHERE token_hash=%s AND expires_at>now()',(digest(token),))
    if not row: fail(404,'Ссылка недействительна или истекла')
    return Response(bytes(row['content']),media_type=row['media_type'],headers={
        'Content-Disposition':"attachment; filename*=UTF-8''"+quote(row['filename']),
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})


def read_import(file):
    data=file.file.read(5*1024*1024+1)
    if len(data)>5*1024*1024: fail(400,'Файл не более 5 МБ')
    suffix=Path(file.filename or '').suffix.lower()
    if suffix=='.csv':
        try:
            text=data.decode('utf-8-sig'); dialect=csv.Sniffer().sniff(text[:4096],delimiters=';,')
            reader=csv.reader(io.StringIO(text),dialect); rows=list(reader)
        except (UnicodeError,csv.Error): fail(400,'Некорректный CSV UTF-8')
    elif suffix=='.xlsx':
        try:
            with ZipFile(io.BytesIO(data)) as archive:
                if sum(x.file_size for x in archive.infolist())>30*1024*1024 or len(archive.infolist())>5000: fail(400,'Слишком большой распакованный XLSX')
            wb=load_workbook(io.BytesIO(data),read_only=True,data_only=False)
            try:
                rows=[]
                for row in wb.active.iter_rows():
                    if len(rows)>1001 or len(row)>25: fail(400,'Максимум 1000 строк, 25 колонок')
                    if any(cell.data_type=='f' for cell in row): fail(400,'Формулы в импортируемом XLSX не допускаются')
                    rows.append([cell.value for cell in row])
            finally: wb.close()
        except (BadZipFile,ValueError,KeyError,OSError): fail(400,'Некорректный XLSX')
    else: fail(400,'Поддерживаются только .xlsx и .csv')
    if not rows or len(rows)<2 or len(rows)>1001: fail(400,'Нужно от 1 до 1000 строк данных')
    headers=[str(x).strip() if x is not None else '' for x in rows[0]]
    if len(set(headers))!=len(headers) or any(not x for x in headers): fail(400,'Пустые или повторяющиеся заголовки')
    return [{headers[i]:value for i,value in enumerate(row) if i<len(headers) and value is not None and value!=''} for row in rows[1:] if any(v is not None and v!='' for v in row)]


@router.post('/import/{entity}')
def import_file(entity:str,file:UploadFile=File(...),user=USER,db=DB):
    require(user,'admin','engineer')
    models={'equipment':c.EquipmentInput,'materials':c.MaterialInput}
    if entity not in models: fail(400,'Импорт: equipment или materials')
    rows=read_import(file); errors=[]; created=[]
    # Inner transactions are savepoints; any error aborts the outer request transaction.
    for line,row in enumerate(rows,2):
        try:
            with db.transaction():
                for k,v in list(row.items()):
                    if isinstance(v,datetime) and k in ('commissioningDate','startDate','warrantyUntil'): row[k]=v.date()
                model=models[entity].model_validate(row)
                if entity=='equipment':
                    data=public.eq_data(model); data.update(created_by=user['id'],updated_by=user['id'])
                else: data=public.material_data(model)
                created.append(insert(db,entity,data)['id'])
        except ValidationError as exc:
            errors.append({'row':line,'fields':['.'.join(map(str,x['loc'])) for x in exc.errors()],'message':'Некорректные поля'})
        except PgError as exc:
            errors.append({'row':line,'message':{'23505':'Дубликат уникального значения','23503':'Неизвестный цех или ссылка','23514':'Нарушено бизнес-правило'}.get(exc.sqlstate,'Ошибка строки')})
    if errors:
        raise HTTPException(400,{'message':'Импорт отменён целиком: исправьте строки','error_code':'VALIDATION_ERROR','details':errors})
    return ok({'imported':len(created),'ids':created,'errors':[]})
