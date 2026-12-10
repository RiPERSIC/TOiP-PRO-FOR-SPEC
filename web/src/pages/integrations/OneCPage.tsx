import { useEffect, useState } from 'react';
import { http } from '../../api/client';
import { Button, Card } from '../../components/ui';
import type { Material, WorkOrder, Paginated } from '../../types';

type Event = { id: string; kind: string; status: string; remoteId?: string; message?: string; payload: unknown };
type State = { configured: boolean; configuration?: string; lastSeen?: string; pending: number };
export default function OneCPage() {
  const [state, setState] = useState<State>();
  const [events, setEvents] = useState<Event[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<Event>();
  const [kind, setKind] = useState('procurement');
  const [orderId, setOrder] = useState('');
  const [entityId, setEntity] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [note, setNote] = useState('');
  const [orders,setOrders]=useState<WorkOrder[]>([]);
  const [materials,setMaterials]=useState<Material[]>([]);
  const [employees,setEmployees]=useState<{id:string;name:string}[]>([]);
  async function load() {
    setBusy(true);
    try {
      const [s, q, o, m, e] = await Promise.all([http.get<State>('/integrations/1c/status'), http.get<{items: Event[]}>('/integrations/1c/bridge/journal', {pageSize: 100}),http.get<Paginated<WorkOrder>>('/work-orders',{pageSize:100}),http.get<Material[]>('/materials'),http.get<{items:{id:string;name:string}[]}>('/integrations/1c/employees')]);
      setState(s.data ?? undefined); setEvents(q.data?.items ?? []); setMessage('');
      setOrders(o.data?.items??[]);setMaterials(m.data??[]);setEmployees(e.data?.items??[]);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Ошибка обмена'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  async function request() {
    setBusy(true);
    try { setMessage((await http.post<{message:string}>('/integrations/1c/sync')).data?.message ?? 'Запрос принят'); }
    catch(e) { setMessage(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setBusy(false); }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await http.post(`/integrations/1c/${kind}`, kind === 'procurement'
        ? {orderId, materialId:entityId, quantity:Number(quantity), reason:note}
        : {orderId, employeeId:entityId, hours:Number(quantity), note});
      setOrder(''); setEntity(''); setNote(''); await load(); setMessage('Запись добавлена в очередь 1С.');
    } catch(e) { setMessage(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setBusy(false); }
  }
  return <section style={{display:'grid', gap:20}}>
    <h1>Интеграция с 1С</h1>
    <p>Откройте TOIRIntegration.epf в Бухгалтерии ПРОФ. Обмен начинается в 1С и идёт через HTTPS API.</p>
    <Card title="Подключение">
      <p data-testid="onec-status">{state ? `${state.configured ? state.configuration : '1С ещё не подключалась'} · В очереди: ${state.pending}` : 'Загрузка…'}</p>
      {state?.lastSeen && <p>Последнее подключение: {new Date(state.lastSeen).toLocaleString('ru-RU')}</p>}
      <Button onClick={() => void load()} disabled={busy}>Обновить журнал</Button>{' '}
      <Button onClick={() => void request()} disabled={busy}>Запросить обмен</Button>
    </Card>
    {message && <p role="status">{message}</p>}
    <Card title="Закупки и трудозатраты">
      <p>Выберите заявку и ресурс. Список сотрудников поступает из 1С; их импорт не создаёт учётные записи входа.</p>
      <form onSubmit={submit} style={{display:'grid',gap:12,maxWidth:600}}>
        <label>Вид <select aria-label="Вид передачи" value={kind} onChange={e=>{setKind(e.target.value);setOrder('');setEntity('');}}><option value="procurement">Запрос на закупку</option><option value="labor">Трудозатраты по закрытой заявке</option></select></label>
        <label>Заявка <select required value={orderId} onChange={e=>setOrder(e.target.value)} aria-label="Заявка для 1С"><option value="">Выберите заявку</option>{orders.filter(o=>kind==='labor'?o.status==='closed':!['closed','canceled'].includes(o.status)).map(o=><option key={o.id} value={o.id}>{o.number} · {o.description.slice(0,70)}</option>)}</select></label>
        <label>{kind==='procurement'?'Материал':'Сотрудник 1С'} <select required value={entityId} onChange={e=>setEntity(e.target.value)} aria-label="Ресурс для 1С"><option value="">Выберите ресурс</option>{(kind==='procurement'?materials:employees).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>{kind==='procurement'?'Количество':'Часы'} <input type="number" min="0.001" step="0.001" required value={quantity} onChange={e=>setQuantity(e.target.value)} /></label>
        <label>Обоснование <textarea required value={note} onChange={e=>setNote(e.target.value)} /></label>
        <Button type="submit" disabled={busy}>Передать в 1С</Button>
      </form>
      <p>В Бухгалтерии заявки на закупку, трудозатраты и простои регистрируются в журнале обработки. Расчёт зарплаты ЗУП и производственное планирование ERP требуют этих конфигураций.</p>
    </Card>
    <Card title="Журнал передачи">
      <table data-testid="onec-journal"><thead><tr><th>Вид</th><th>Статус</th><th>Документ 1С</th><th>Действие</th></tr></thead><tbody>
        {events.map(x=><tr key={x.id}><td>{x.kind}</td><td>{x.status}</td><td>{x.remoteId || '—'}</td><td><Button onClick={()=>setDetail(x)}>Открыть запись</Button></td></tr>)}
      </tbody></table>
      <p>draft — сохранённый черновик; posted — проведённое списание; registered — регистрация в 1С без бухгалтерского проведения.</p>
      {detail && <div role="dialog" aria-label="Запись обмена"><pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(detail,null,2)}</pre><Button onClick={()=>setDetail(undefined)}>Закрыть запись</Button></div>}
    </Card>
  </section>;
}
