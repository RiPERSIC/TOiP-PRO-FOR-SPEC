"""Authenticated mobile attachments and equipment documents."""
import hashlib
import io
from pathlib import PurePath
from uuid import uuid4
from typing import Literal
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import Response
from pydantic import Field
from PIL import Image, UnidentifiedImageError
from .schemas import Model, UUID
from .db import one, many, insert
from .security import DB, USER, require, require_brigade_leader, scoped_order, scoped_equipment
from .errors import ok, fail
from .wire import wire

router=APIRouter(tags=['Mobile attachments and documents'])


def photo_wire(row):
    return {'id':row['id'],'orderId':row['order_id'],'kind':row['kind'],
            'fileName':row['file_name'],'mimeType':row['mime_type'],'createdAt':row['created_at'],
            'url':f"/api/v1/work-orders/{row['order_id']}/photos/{row['id']}/file"}


@router.get('/work-orders/{item_id}/photos')
def photos(item_id:str,user=USER,db=DB):
    scoped_order(db,user,item_id)
    rows=many(db,'SELECT id,order_id,kind,file_name,mime_type,created_at FROM work_order_photos WHERE order_id=%s ORDER BY created_at,id',(item_id,))
    return ok([photo_wire(row) for row in rows])


@router.post('/work-orders/{item_id}/photos',status_code=201)
def upload_photo(item_id:str,file:UploadFile=File(...),kind:Literal['before','after']=Form(...),
                 operationId:str=Form(default='',max_length=128),user=USER,db=DB):
    require(user,'admin','master','brigade_member'); require_brigade_leader(db,user)
    order=scoped_order(db,user,item_id,True)
    content=file.file.read(5*1024*1024+1)
    if not content or len(content)>5*1024*1024: fail(400,'Фото: допустимый размер до 5 МБ')
    if content.startswith(b'\xff\xd8\xff'): mime='image/jpeg'; suffix='.jpg'
    elif content.startswith(b'\x89PNG\r\n\x1a\n'): mime='image/png'; suffix='.png'
    else: fail(400,'Поддерживаются фотографии JPEG и PNG')
    try:
        with Image.open(io.BytesIO(content)) as image:
            if image.width*image.height>25_000_000: fail(400,'Разрешение фото: не более 25 мегапикселей')
            image.verify()
    except (UnidentifiedImageError,OSError,ValueError,Image.DecompressionBombError):
        fail(400,'Фото повреждено или имеет недопустимый формат')
    operation=operationId or str(uuid4())
    checksum=hashlib.sha256(content).hexdigest()
    previous=one(db,'SELECT * FROM work_order_photos WHERE actor_id=%s AND operation_id=%s',(user['id'],operation))
    if previous:
        if previous['order_id']!=item_id or previous['kind']!=kind or previous['content_hash']!=checksum:
            fail(409,'Идентификатор операции уже использован для другого снимка')
        return ok(photo_wire(previous))
    if kind=='before' and order['status'] not in ('assigned','in_progress'): fail(409,'Фото дефекта недоступно на этом этапе')
    if kind=='after' and order['status'] not in ('in_progress','completed'): fail(409,'Сначала начните работу')
    name=PurePath((file.filename or 'photo').replace('\\','/')).name[:180]
    if not name.lower().endswith(('.jpg','.jpeg','.png')): name='photo'+suffix
    row=insert(db,'work_order_photos',{'order_id':item_id,'actor_id':user['id'],'operation_id':operation,
        'kind':kind,'file_name':name,'mime_type':mime,'content':content,'content_hash':checksum})
    return ok(photo_wire(row))


@router.get('/work-orders/{item_id}/photos/{photo_id}/file')
def photo_file(item_id:str,photo_id:str,user=USER,db=DB):
    scoped_order(db,user,item_id)
    row=one(db,'SELECT * FROM work_order_photos WHERE id=%s AND order_id=%s',(photo_id,item_id))
    if not row: fail(404,'Фото не найдено')
    return Response(bytes(row['content']),media_type=row['mime_type'],headers={
        'Content-Disposition':'inline; filename="photo'+('.png' if row['mime_type']=='image/png' else '.jpg')+'"',
        'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})


class DocumentInput(Model):
    title:str=Field(min_length=1,max_length=200)
    body:str=Field(min_length=1,max_length=20000)


@router.get('/equipment/{item_id}/documents')
def documents(item_id:str,user=USER,db=DB):
    equipment=scoped_equipment(db,user,item_id)
    labels=[('name','Оборудование'),('model','Модель'),('inventory_number','Инвентарный номер'),
            ('serial_number','Заводской номер'),('manufacturer','Производитель'),('commissioned_on','Дата ввода')]
    passport={'id':'passport-'+item_id,'title':'Паспорт оборудования',
              'body':'\n'.join(f'{title}: {equipment[key]}' for key,title in labels if equipment.get(key))}
    if equipment.get('passport_url'): passport['url']=equipment['passport_url']
    result=[passport]
    result.extend({'id':row['id'],'title':row['title'],'body':row['body']} for row in many(db,
        'SELECT id,title,body FROM equipment_documents WHERE equipment_id=%s ORDER BY created_at,id',(item_id,)))
    return ok(result)


@router.post('/equipment/{item_id}/documents',status_code=201)
def create_document(item_id:str,body:DocumentInput,user=USER,db=DB):
    require(user,'admin','master','engineer'); scoped_equipment(db,user,item_id)
    row=insert(db,'equipment_documents',{'equipment_id':item_id,'title':body.title,'body':body.body,'created_by':user['id']})
    return ok({'id':row['id'],'title':row['title'],'body':row['body']})


class LeaderInput(Model):
    leaderId:UUID|None=None


class WorkshopInput(Model):
    code:str=Field(min_length=1,max_length=30)
    name:str=Field(min_length=1,max_length=200)


@router.post('/workshops',status_code=201)
def create_workshop(body:WorkshopInput,user=USER,db=DB):
    require(user,'admin')
    row=insert(db,'workshops',{'code':body.code,'name':body.name})
    return ok({'id':row['id'],'code':row['code'],'shortName':row['code'],'name':row['name']})


class BrigadeInput(Model):
    code:str=Field(min_length=1,max_length=30)
    name:str=Field(min_length=1,max_length=200)
    specialization:str=Field(min_length=1,max_length=200)
    workshopId:UUID|None=None
    isActive:bool=True


@router.post('/brigades',status_code=201)
def create_brigade(body:BrigadeInput,user=USER,db=DB):
    require(user,'admin','master')
    workshop=body.workshopId
    if user['role']=='master':
        workshop=workshop or user['workshop_id']
        if workshop!=user['workshop_id']: fail(403,'Бригаду можно создать только в своём цехе')
    if workshop and not one(db,'SELECT id FROM workshops WHERE id=%s',(workshop,)): fail(400,'Цех не найден')
    return ok(wire(insert(db,'brigades',{'code':body.code,'name':body.name,'specialization':body.specialization,'workshop_id':workshop,'active':body.isActive})))


@router.put('/brigades/{item_id}/leader')
def set_leader(item_id:str,body:LeaderInput,user=USER,db=DB):
    require(user,'admin','master')
    brigade=one(db,'SELECT * FROM brigades WHERE id=%s FOR UPDATE',(item_id,))
    if not brigade or user['role']=='master' and brigade['workshop_id']!=user['workshop_id']:
        fail(404,'Бригада не найдена')
    if body.leaderId and not one(db,"SELECT id FROM users WHERE id=%s AND brigade_id=%s AND role='brigade_member' AND active",(body.leaderId,item_id)):
        fail(400,'Бригадир должен быть действующим участником этой бригады')
    row=db.execute('UPDATE brigades SET leader_id=%s WHERE id=%s RETURNING *',(body.leaderId,item_id)).fetchone()
    return ok(wire(row))
