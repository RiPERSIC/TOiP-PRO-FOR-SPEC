import asyncio
import logging
import time
from contextlib import asynccontextmanager
from uuid import uuid4
from fastapi import FastAPI,Request,HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.openapi.utils import get_openapi
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.concurrency import run_in_threadpool
from pydantic import ValidationError
import psycopg
from .config import settings
from .db import connect,one
from .errors import ok
from . import public,extras,analytics,files,reminders,mobile
from .security import decode

logging.basicConfig(level=logging.INFO,format='%(message)s')
logger=logging.getLogger('toir')


async def housekeeping():
    while True:
        try: await run_in_threadpool(reminders.tick)
        except Exception: logger.exception('Reminder task failed')
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(app):
    task=asyncio.create_task(housekeeping())
    yield
    task.cancel()
    try: await task
    except asyncio.CancelledError: pass


app=FastAPI(title='ТОиР-Проф API',version='1.1.0',description='Backend по Приложениям 5/6 и API-CONTRACT 1.0. Совместимый JSON camelCase. Реальные файлы и строгие бизнес-правила описаны в docs/INTEGRATION.md.',lifespan=lifespan)
app.add_middleware(GZipMiddleware,minimum_size=1000)


def error(status,message,code,details=None,headers=None):
    data={'success':False,'data':None,'message':message,'error_code':code}
    if details is not None: data['details']=details
    return JSONResponse(status_code=status,content=jsonable_encoder(data),headers=headers)


@app.exception_handler(StarletteHTTPException)
async def http_error(request,exc):
    status=404 if exc.status_code==405 else exc.status_code
    default={400:'VALIDATION_ERROR',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',429:'RATE_LIMITED'}.get(status,'INTERNAL_ERROR')
    detail=exc.detail if isinstance(exc.detail,dict) else {'message':str(exc.detail)}
    return error(status,detail.get('message','Ошибка'),detail.get('error_code',default),detail.get('details'),exc.headers)


async def validation_error(request,exc):
    details=[{'field':'.'.join(map(str,x['loc'])),'message':x['msg']} for x in exc.errors()]
    return error(400,'Некорректно заполнены поля: '+', '.join(x['field'] for x in details), 'VALIDATION_ERROR',details)


app.add_exception_handler(RequestValidationError,validation_error)
app.add_exception_handler(ValidationError,validation_error)


@app.exception_handler(psycopg.Error)
async def postgres_error(request,exc):
    code=exc.sqlstate
    if code=='23505': return error(409,'Дубликат уникального значения','CONFLICT')
    if code=='23P01': return error(409,'Бригада занята в пересекающийся период','CONFLICT')
    if code=='23503': return error(409,'Связанная запись отсутствует или используется','CONFLICT')
    if code=='23514':
        text=str(exc).split('\n')[0]
        messages={
            'Decommissioned equipment cannot be reactivated':'Списанное оборудование нельзя вернуть в работу',
            'Equipment start cannot be in the future':'Дата ввода в работу не может быть в будущем',
            'Invalid work order dates':'Неверная последовательность дат заявки',
            'Cannot cancel a started order':'Начатую заявку нельзя отменить',
            'Invalid work order transition':'Недопустимый переход статуса',
            'Insufficient material stock':'Недостаточный остаток материала',
            'Usage requires an in-progress order':'Материалы списываются только во время выполнения заявки',
            'Material usages are immutable':'Списания нельзя изменять или удалять',
            'Only created orders can be deleted':'Удаляется только созданная заявка',
        }
        conflict=text in messages and text not in ('Equipment start cannot be in the future','Invalid work order dates')
        return error(409 if conflict else 400,messages.get(text,'Нарушено ограничение данных'),'CONFLICT' if conflict else 'VALIDATION_ERROR')
    if code in ('23502','22007','22008','22P02','22003'): return error(400,'Некорректное значение поля','VALIDATION_ERROR')
    if code in ('40001','40P01'): return error(409,'Конкурирующее изменение: повторите запрос','CONFLICT')
    logger.error('Database error request=%s sqlstate=%s',getattr(request.state,'request_id','-'),code)
    return error(500,'Внутренняя ошибка сервера','INTERNAL_ERROR')


@app.exception_handler(Exception)
async def unexpected(request,exc):
    logger.exception('Unhandled error request=%s',getattr(request.state,'request_id','-'))
    return error(500,'Внутренняя ошибка сервера','INTERNAL_ERROR')


def apply_limit(key,limit):
    # Persisted, atomic, per-minute window; works with multiple API workers.
    with connect() as db:
        row=one(db,"""INSERT INTO rate_buckets(key,bucket,hits) VALUES(%s,floor(extract(epoch FROM clock_timestamp())/60)::bigint,1)
          ON CONFLICT(key,bucket) DO UPDATE SET hits=rate_buckets.hits+1 RETURNING hits""",(key,))
        return row['hits']>limit


@app.middleware('http')
async def controls(request:Request,call_next):
    request_id=str(uuid4()); request.state.request_id=request_id; started=time.monotonic()
    try:
        length=request.headers.get('content-length')
        maximum=6*1024*1024 if '/import/' in request.url.path or request.url.path.endswith('/photos') else 1024*1024
        if length and (not length.isdigit() or int(length)>maximum): return error(400,'Превышен размер запроса','VALIDATION_ERROR')
        if request.method not in ('GET','HEAD','OPTIONS'):
            body=await request.body()
            if len(body)>maximum: return error(400,'Превышен размер запроса','VALIDATION_ERROR')
        if request.method!='OPTIONS' and request.url.path not in ('/health','/docs','/openapi.json','/redoc'):
            identity='ip:'+(request.client.host if request.client else 'unknown')
            token=request.headers.get('authorization','')
            if token.lower().startswith('bearer '):
                try: identity='user:'+decode(token[7:])['sub']
                except Exception: pass
            if await run_in_threadpool(apply_limit,identity,settings.rate_limit):
                return error(429,'Превышен лимит запросов','RATE_LIMITED',headers={'Retry-After':str(60-int(time.time())%60)})
            if request.url.path.endswith(('/auth/login','/auth/refresh')):
                ip=request.client.host if request.client else 'unknown'
                if await run_in_threadpool(apply_limit,'auth:'+ip,settings.login_rate_limit):
                    return error(429,'Слишком много попыток входа','RATE_LIMITED',headers={'Retry-After':str(60-int(time.time())%60)})
        response=await call_next(request)
    except psycopg.Error as exc: response=await postgres_error(request,exc)
    response.headers['X-Request-ID']=request_id
    response.headers['Cache-Control']='no-store'
    response.headers['X-Content-Type-Options']='nosniff'
    # Log the route pattern, never capability tokens, bodies or Authorization headers.
    route=request.scope.get('route'); path=getattr(route,'path','unmatched')
    logger.info('request_id=%s method=%s route=%s status=%s ms=%.1f',request_id,request.method,path,response.status_code,(time.monotonic()-started)*1000)
    return response


@app.get('/health',tags=['Operations'])
def health():
    with connect() as db: one(db,'SELECT 1')
    return ok({'status':'ok','database':'postgresql','contract':'1.1.0'})


for router in (public.router,extras.router,analytics.router,files.router,mobile.router):
    app.include_router(router,prefix='/api/v1')
    app.include_router(router,prefix='/api',include_in_schema=False)


def custom_openapi():
    if app.openapi_schema: return app.openapi_schema
    schema=get_openapi(title=app.title,version=app.version,description=app.description,routes=app.routes)
    from .openapi_shapes import enrich
    enrich(schema)
    app.openapi_schema=schema
    return schema


app.openapi=custom_openapi

# CORS is outermost so early rate/body-limit responses remain readable by the web client.
app.add_middleware(CORSMiddleware,allow_origins=[x.strip() for x in settings.cors_origins.split(',') if x.strip()],
                   allow_methods=['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
                   allow_headers=['Authorization','Content-Type','Idempotency-Key','X-Request-ID'],
                   expose_headers=['Retry-After','Content-Disposition','X-Request-ID'],allow_credentials=False)
