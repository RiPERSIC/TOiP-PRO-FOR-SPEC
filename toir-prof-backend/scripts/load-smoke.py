"""Optional live HTTP load smoke. Writes ONLY to an explicitly named toir_test* database.
Run the API against that same database before starting. Not a production benchmark.
"""
import asyncio,json,os,statistics,time,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
url=os.environ.get('TEST_DATABASE_URL','')
if not url.rsplit('/',1)[-1].startswith('toir_test'):
    raise SystemExit('Set TEST_DATABASE_URL to a disposable toir_test* database')
os.environ['DATABASE_URL']=url
from app.db import connect,one,insert
from app.security import tokens
import httpx

BASE=os.environ.get('LOAD_API_URL','http://127.0.0.1:18039')


def prepare():
    headers=[]
    with connect() as db:
        count=one(db,'SELECT count(*) n FROM equipment WHERE deleted_at IS NULL')['n']
        needed=max(0,10000-count)
        db.execute("""INSERT INTO equipment(id,inventory_number,name,model,workshop_id,commissioned_on,started_on)
          SELECT 'BENCH-'||n,'BENCH-'||n,'Нагрузочное оборудование '||n,'BENCH','WS-1','2020-01-01','2020-01-01'
          FROM generate_series(1,%s) n ON CONFLICT DO NOTHING""",(needed,))
        password=one(db,"SELECT password_hash FROM users WHERE id='US-1'")['password_hash']
        for i in range(100):
            uid='BENCH-USER-'+str(i)
            user=one(db,'SELECT * FROM users WHERE id=%s',(uid,))
            if not user: user=insert(db,'users',{'id':uid,'email':f'bench{i}@toir-prof.ru','full_name':'Нагрузочный пользователь','password_hash':password,'role':'manager'})
            pair=tokens(db,user)
            headers.append({'Authorization':'Bearer '+pair['access_token']})
        count=one(db,'SELECT count(*) n FROM equipment WHERE deleted_at IS NULL')['n']
    return headers,count


async def run():
    headers,count=prepare(); times=[]
    async with httpx.AsyncClient(limits=httpx.Limits(max_connections=100,max_keepalive_connections=100),timeout=60) as client:
        async def hit(h):
            start=time.perf_counter()
            r=await client.get(BASE+'/api/v1/equipment?pageSize=25',headers=h)
            times.append((time.perf_counter()-start)*1000)
            if r.status_code==200 and r.json()['data']['total']!=count: raise RuntimeError('Unexpected database: API and test URL must match')
            return r.status_code
        start=time.perf_counter(); statuses=await asyncio.gather(*(hit(h) for h in headers)); elapsed=time.perf_counter()-start
    result={'equipment_rows':count,'distinct_users':100,'concurrent_requests':100,'status_counts':{str(k):statuses.count(k) for k in set(statuses)},
            'wall_seconds':round(elapsed,3),'median_ms':round(statistics.median(times),2),'p95_ms':round(sorted(times)[94],2),
            'scope':'one GET equipment page per user on a local development server; not a sustained or production load test'}
    print(json.dumps(result,ensure_ascii=False,indent=2))
    if any(x!=200 for x in statuses): raise SystemExit(1)


if __name__=='__main__': asyncio.run(run())
