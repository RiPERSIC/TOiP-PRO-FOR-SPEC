// Minimal transport example for a React/Vite client. Adapt storage to your application.
const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api/v1').replace(/\/$/, '');
type Envelope<T> = { success: boolean; data: T; message: string; error_code?: string; details?: unknown };
type LoginResult = { accessToken: string; refreshToken: string; user: { id: string; role: string } };
let accessToken = '';
let refreshToken = '';
let refreshInFlight: Promise<void> | null = null;

export async function login(email: string, password: string): Promise<LoginResult> {
  const result = await request<LoginResult>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }, false);
  accessToken = result.accessToken; refreshToken = result.refreshToken;
  return result;
}

async function refresh(): Promise<void> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const result = await request<LoginResult>('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken }) }, false);
        accessToken = result.accessToken; refreshToken = result.refreshToken;
      } catch (error) {
        accessToken = ''; refreshToken = ''; throw error;
      } finally { refreshInFlight = null; }
    })();
  }
  return refreshInFlight;
}

export async function request<T>(path: string, init: RequestInit = {}, retry401 = true): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const response = await fetch(BASE + path, { ...init, headers });
  if (response.status === 401 && retry401 && refreshToken) {
    await refresh(); return request<T>(path, init, false);
  }
  const body: Envelope<T> = await response.json();
  if (!response.ok || !body.success) {
    const error = Object.assign(new Error(body.message), { status: response.status, code: body.error_code, details: body.details });
    throw error;
  }
  return body.data;
}

export async function downloadReport(type: string, format: 'pdf' | 'csv' | 'xlsx'): Promise<void> {
  const link = await request<{ url: string; filename: string }>('/export/report', {
    method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ type, format }),
  });
  const downloadUrl = new URL(link.url, new URL(BASE, location.origin).origin);
  const response = await fetch(downloadUrl);
  if (!response.ok) throw new Error('Ссылка истекла. Сформируйте отчёт заново.');
  const blobUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a'); anchor.href = blobUrl; anchor.download = link.filename;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export async function importMaterials(file: File): Promise<unknown> {
  const form = new FormData(); form.append('file', file);
  return request('/import/materials', { method: 'POST', body: form });
}
