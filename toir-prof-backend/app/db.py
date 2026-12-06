import psycopg
import asyncio
from weakref import WeakKeyDictionary
from starlette.concurrency import run_in_threadpool
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from .config import settings


def connect():
    return psycopg.connect(settings.database_url, row_factory=dict_row, options='-c timezone=Europe/Moscow')


_limiters=WeakKeyDictionary()


async def get_db():
    # Bound open request connections without blocking the worker thread pool while waiting.
    # Per-loop limiters also work in TestClient and multi-worker servers.
    loop=asyncio.get_running_loop()
    if loop not in _limiters: _limiters[loop]=asyncio.Semaphore(32)
    async with _limiters[loop]:
        db=await run_in_threadpool(connect)
        try:
            yield db
            await run_in_threadpool(db.commit)
        except BaseException:
            await run_in_threadpool(db.rollback)
            raise
        finally:
            await run_in_threadpool(db.close)


def one(db, sql, args=()):
    return db.execute(sql, args).fetchone()


def many(db, sql, args=()):
    return db.execute(sql, args).fetchall()


def insert(db, table, data):
    # Table/column names come only from application-owned constants or validated Pydantic fields.
    from psycopg import sql
    keys = list(data)
    query = sql.SQL('INSERT INTO {} ({}) VALUES ({}) RETURNING *').format(
        sql.Identifier(table), sql.SQL(',').join(map(sql.Identifier, keys)),
        sql.SQL(',').join(sql.Placeholder() for _ in keys))
    return db.execute(query, [Jsonb(v) if isinstance(v, dict) else v for v in data.values()]).fetchone()


def update(db, table, item_id, data):
    from psycopg import sql
    query = sql.SQL('UPDATE {} SET {} WHERE id=%s RETURNING *').format(
        sql.Identifier(table), sql.SQL(',').join(sql.SQL('{}=%s').format(sql.Identifier(k)) for k in data))
    return db.execute(query, [*data.values(), item_id]).fetchone()
