import { useState } from 'react';
import { http } from '../../api/client';
import { Button, Card } from '../../components/ui';
import { useApiQuery } from '../../hooks/useApiQuery';
import type { Material } from '../../types';

export function OneCProcurementForm({orderId}:{orderId:string}) {
  const [open,setOpen]=useState(false);
  const [material,setMaterial]=useState('');
  const [quantity,setQuantity]=useState('1');
  const [reason,setReason]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const materials=useApiQuery<Material[]>(open?'/materials':null);
  async function submit(e:React.FormEvent) {
    e.preventDefault();setBusy(true);
    try {await http.post('/integrations/1c/procurement',{orderId,materialId:material,quantity:Number(quantity),reason});setMessage('Запрос зарегистрирован в очереди 1С.');setOpen(false);}
    catch(e){setMessage(e instanceof Error?e.message:'Ошибка передачи');}
    finally{setBusy(false);}
  }
  return <Card title="Снабжение через 1С">
    <Button onClick={()=>setOpen(!open)}>{open?'Скрыть запрос':'Запросить деталь в 1С'}</Button>
    {open&&<form onSubmit={submit} style={{display:'grid',gap:12,marginTop:16}}>
      <label>Материал <select aria-label="Деталь для закупки" required value={material} onChange={e=>setMaterial(e.target.value)}><option value="">Выберите материал</option>{(materials.data??[]).map(m=><option key={m.id} value={m.id}>{m.name} · остаток {m.quantity} {m.unit}</option>)}</select></label>
      <label>Количество <input aria-label="Количество для закупки" required type="number" min="0.001" step="0.001" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
      <label>Обоснование <textarea aria-label="Обоснование закупки" required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <Button type="submit" disabled={busy}>Отправить запрос на закупку</Button>
    </form>}
    {message&&<p role="status">{message}</p>}
  </Card>;
}
