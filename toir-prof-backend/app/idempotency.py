import hashlib
import json
from functools import wraps
from fastapi.encoders import jsonable_encoder
from .db import one,insert
from .errors import fail


def idempotent(fn):
    """Same key + actor + operation + payload returns a committed result, in one DB transaction."""
    @wraps(fn)
    def wrapped(*args,**kwargs):
        request=kwargs['request']; db=kwargs['db']; user=kwargs['user']
        key=request.headers.get('Idempotency-Key')
        if not key: return fn(*args,**kwargs)
        if not 1<=len(key)<=128: fail(400,'Idempotency-Key: максимум 128 символов')
        payload=jsonable_encoder(kwargs.get('body'))
        signature=hashlib.sha256(json.dumps([request.method,request.url.path,payload],sort_keys=True,ensure_ascii=False).encode()).hexdigest()
        lock=user['id']+':'+key
        db.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',(lock,))
        cached=one(db,'SELECT * FROM idempotency_keys WHERE user_id=%s AND key=%s',(user['id'],key))
        if cached:
            if cached['request_hash']!=signature: fail(409,'Idempotency-Key уже использован для другого запроса')
            return cached['response']
        result=fn(*args,**kwargs)
        insert(db,'idempotency_keys',{'user_id':user['id'],'key':key,'request_hash':signature,'status':200,'response':jsonable_encoder(result)})
        return result
    return wrapped
