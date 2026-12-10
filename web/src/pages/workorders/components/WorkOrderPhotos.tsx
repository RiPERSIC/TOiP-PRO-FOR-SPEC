import { useEffect, useState } from 'react';
import { API_BASE, refreshSession } from '../../../api/client';
import { getToken } from '../../../api/token';
import { Button, Card } from '../../../components/ui';
import { useApiQuery } from '../../../hooks/useApiQuery';
import { formatDateTime } from '../../../utils/format';

interface WorkOrderPhoto {
  id: string;
  kind: 'before' | 'after';
  fileName: string;
  createdAt: string;
}

async function loadPhoto(orderId: string, photoId: string): Promise<string> {
  const path = `/work-orders/${encodeURIComponent(orderId)}/photos/${encodeURIComponent(photoId)}/file`;
  const send = () => {
    const token = getToken();
    return fetch(API_BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  };
  let response = await send();
  if (response.status === 401 && await refreshSession()) response = await send();
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return URL.createObjectURL(await response.blob());
}

export function WorkOrderPhotos({ orderId }: { orderId: string }) {
  const photos = useApiQuery<WorkOrderPhoto[]>(`/work-orders/${encodeURIComponent(orderId)}/photos`);
  const [images, setImages] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    setImages({});
    setFailed({});
    for (const photo of photos.data ?? []) {
      void loadPhoto(orderId, photo.id).then(url => {
        if (cancelled) URL.revokeObjectURL(url);
        else {
          created.push(url);
          setImages(current => ({ ...current, [photo.id]: url }));
        }
      }).catch(() => {
        if (!cancelled) setFailed(current => ({ ...current, [photo.id]: true }));
      });
    }
    return () => {
      cancelled = true;
      created.forEach(url => URL.revokeObjectURL(url));
    };
  }, [orderId, photos.data]);

  return (
    <Card title="Фото до и после работ">
      <Button variant="secondary" onClick={photos.refresh}>Обновить фото</Button>
      {photos.loading && !photos.data ? <p className="muted small">Загрузка фотографий…</p> : null}
      {photos.error ? <p role="alert">Не удалось получить фотографии: {photos.error}</p> : null}
      {!photos.loading && !photos.error && photos.data?.length === 0
        ? <p className="muted small">На сервере пока нет фотографий. Проверьте очередь синхронизации на телефоне.</p>
        : null}
      <div className="wo-photos">
        {(photos.data ?? []).map(photo => (
          <figure className="wo-photo" key={photo.id}>
            {images[photo.id]
              ? <a href={images[photo.id]} target="_blank" rel="noreferrer"><img src={images[photo.id]} alt={`${photo.kind === 'before' ? 'До' : 'После'} работ: ${photo.fileName}`} loading="lazy" /></a>
              : <div className="wo-photo__placeholder">{failed[photo.id] ? 'Не удалось открыть фото' : 'Загрузка…'}</div>}
            <figcaption>{photo.kind === 'before' ? 'До работ' : 'После работ'} · {formatDateTime(photo.createdAt)}</figcaption>
          </figure>
        ))}
      </div>
    </Card>
  );
}
