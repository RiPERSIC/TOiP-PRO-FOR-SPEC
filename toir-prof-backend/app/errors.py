from fastapi import HTTPException


def fail(status, message, code=None):
    raise HTTPException(status, {'message': message, 'error_code': code or {
        400:'VALIDATION_ERROR',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'NOT_FOUND',
        409:'CONFLICT',429:'RATE_LIMITED',500:'INTERNAL_ERROR'}.get(status,'ERROR')})


def ok(data=None, message='Операция выполнена'):
    return {'success': True, 'data': data, 'message': message}
