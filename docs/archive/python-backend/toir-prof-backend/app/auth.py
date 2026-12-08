from fastapi import APIRouter, Request
from . import schemas as s
from .db import one, many, insert, update
from .errors import ok, fail
from .security import DB, USER, safe_user, verify, hasher, tokens, digest, require, now

router=APIRouter(tags=['Authentication and users'])
DUMMY_HASH=hasher.hash('unused-timing-placeholder')


@router.post('/auth/login')
def login(body:s.Login,request:Request,db=DB):
    user=one(db,'SELECT * FROM users WHERE email=%s',(str(body.email).lower(),))
    valid=verify(body.password,user['password_hash'] if user else DUMMY_HASH)
    if not user or not valid or not user['active']:
        fail(401,'Неверный email или пароль')
    return ok(tokens(db,user),'Вход выполнен')


@router.post('/auth/refresh')
def refresh(body:s.Refresh,db=DB):
    session=one(db,'SELECT * FROM auth_sessions WHERE refresh_hash=%s AND revoked_at IS NULL AND expires_at>now() FOR UPDATE',
                (digest(body.refresh_token),))
    if not session:
        fail(401,'Недействительный refresh-токен')
    user=one(db,'SELECT * FROM users WHERE id=%s AND active',(session['user_id'],))
    if not user:
        fail(401,'Пользователь заблокирован')
    return ok(tokens(db,user,session['id']))


@router.post('/auth/logout')
def logout(user=USER,db=DB):
    db.execute('UPDATE auth_sessions SET revoked_at=%s WHERE id=%s',(now(),user['session_id']))
    return ok(message='Сессия завершена')


@router.get('/auth/me')
def me(user=USER):
    return ok(safe_user(user))


@router.get('/users')
def users(page:int=1,page_size:int=25,user=USER,db=DB):
    require(user,'admin')
    if page<1 or page_size not in (25,50,100): fail(400,'Недопустимая пагинация')
    return ok({'items':[safe_user(x) for x in many(db,'SELECT * FROM users ORDER BY email LIMIT %s OFFSET %s',(page_size,(page-1)*page_size))],
               'total':one(db,'SELECT count(*) n FROM users')['n'],'page':page,'page_size':page_size})


@router.post('/users',status_code=201)
def create_user(body:s.UserCreate,user=USER,db=DB):
    require(user,'admin')
    data=body.model_dump(exclude={'password'})
    data['email']=str(body.email).lower()
    data['password_hash']=hasher.hash(body.password)
    return ok(safe_user(insert(db,'users',data)))


@router.get('/users/{item_id}')
def get_user(item_id:s.UUID,user=USER,db=DB):
    require(user,'admin')
    row=one(db,'SELECT * FROM users WHERE id=%s',(item_id,))
    if not row: fail(404,'Пользователь не найден')
    return ok(safe_user(row))


@router.patch('/users/{item_id}')
def patch_user(item_id:s.UUID,body:s.UserPatch,user=USER,db=DB):
    require(user,'admin')
    data=body.model_dump(exclude_unset=True)
    if not data: fail(400,'Нет полей для изменения')
    if item_id==user['id'] and (data.get('active') is False or ('role' in data and data['role']!='admin')):
        fail(409,'Нельзя заблокировать или понизить собственную учётную запись')
    if 'password' in data:
        if data['password'] is None: fail(400,'Пароль не может быть null')
        data['password_hash']=hasher.hash(data.pop('password'))
    row=update(db,'users',item_id,data)
    if not row: fail(404,'Пользователь не найден')
    if data.get('active') is False or 'password_hash' in data:
        db.execute('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=%s',(item_id,))
    return ok(safe_user(row))
