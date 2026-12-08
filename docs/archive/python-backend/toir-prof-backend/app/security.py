import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from .config import settings
from .db import get_db, one, insert
from .errors import fail

hasher = PasswordHasher()
bearer = HTTPBearer(auto_error=False)
DB = Depends(get_db, scope='function')
ALGORITHM = 'HS256'


def now():
    return datetime.now(timezone.utc)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def verify(password, encoded):
    try:
        return hasher.verify(encoded,password)
    except (VerificationError,InvalidHashError):
        return False


def safe_user(user):
    return {k:v for k,v in user.items() if k != 'password_hash'}


def tokens(db,user,session_id=None):
    sid = session_id or str(uuid4())
    refresh = jwt.encode({'sub':str(user['id']),'sid':str(sid),'jti':secrets.token_urlsafe(24), 'typ':'refresh','iat':now(),'exp':now()+timedelta(days=7),'iss':'toir-prof','aud':'toir-clients'},settings.jwt_secret,algorithm=ALGORITHM)
    if session_id:
        db.execute('UPDATE auth_sessions SET refresh_hash=%s,expires_at=%s WHERE id=%s',
                   (digest(refresh),now()+timedelta(days=7),sid))
    else:
        insert(db,'auth_sessions',{'id':sid,'user_id':user['id'],'refresh_hash':digest(refresh),
                                 'expires_at':now()+timedelta(days=7)})
    access = jwt.encode({'sub':str(user['id']),'sid':str(sid),'iat':now(),'exp':now()+timedelta(hours=1),'typ':'access','role':user['role'],
                         'iss':'toir-prof','aud':'toir-clients'},settings.jwt_secret,algorithm=ALGORITHM)
    return {'access_token':access,'refresh_token':refresh,'token_type':'bearer','expires_in':3600,
            'user':safe_user(user)}


def decode(value,expected_type="access"):
    claims = jwt.decode(value,settings.jwt_secret,algorithms=[ALGORITHM],audience='toir-clients',
                      issuer='toir-prof',options={'require':['sub','sid','exp','iat','typ']})
    if claims['typ'] != expected_type:
        raise jwt.InvalidTokenError('Wrong token type')
    return claims


def current_user(request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer), db=DB):
    if credentials is None:
        fail(401,'Требуется Bearer-токен')
    try:
        claims = decode(credentials.credentials)
        user = one(db,'''SELECT u.*,s.id AS session_id FROM users u JOIN auth_sessions s ON s.user_id=u.id
                        WHERE u.id=%s AND s.id=%s AND u.active AND s.revoked_at IS NULL AND s.expires_at>now()''',
                   (claims['sub'],claims['sid']))
    except (jwt.PyJWTError,ValueError):
        fail(401,'Недействительный или истёкший токен')
    if not user:
        fail(401,'Сессия завершена или пользователь заблокирован')
    db.execute("SELECT set_config('app.actor_id',%s,true),set_config('app.ip',%s,true)",
               (str(user['id']),request.client.host if request.client else 'unknown'))
    return user


USER = Depends(current_user)


def require(user,*roles):
    if user['role'] not in roles:
        fail(403,'Недостаточно прав')


def require_brigade_leader(db,user):
    if user['role']=='brigade_member' and not one(db,
            'SELECT id FROM brigades WHERE id=%s AND leader_id=%s AND active',
            (user['brigade_id'],user['id'])):
        fail(403,'Изменение заявки доступно только бригадиру')


def equipment_scope(user,alias='e'):
    if user['role']=='master':
        return f'{alias}.workshop_id=%s',[user['workshop_id']]
    if user['role']=='brigade_member':
        return f'''EXISTS (SELECT 1 FROM work_orders sw WHERE sw.equipment_id={alias}.id AND sw.brigade_id=%s)''',[user['brigade_id']]
    return 'TRUE',[]


def order_scope(user,alias='w'):
    if user['role']=='master':
        return f'EXISTS (SELECT 1 FROM equipment se WHERE se.id={alias}.equipment_id AND se.workshop_id=%s)',[user['workshop_id']]
    if user['role']=='brigade_member':
        return f'{alias}.brigade_id=%s',[user['brigade_id']]
    return 'TRUE',[]


def scoped_equipment(db,user,item_id,lock=False):
    scope,args = equipment_scope(user)
    row=one(db,f'SELECT e.* FROM equipment e WHERE e.id=%s AND e.deleted_at IS NULL AND {scope}'+(' FOR UPDATE' if lock else ''),[item_id,*args])
    if not row:
        fail(404,'Оборудование не найдено')
    return row


def scoped_order(db,user,item_id,lock=False):
    scope,args=order_scope(user)
    row=one(db,f'SELECT w.* FROM work_orders w WHERE w.id=%s AND {scope}'+(' FOR UPDATE' if lock else ''),[item_id,*args])
    if not row:
        fail(404,'Заявка не найдена')
    return row
