import { API_BASE, http } from '../../api/client';
import type { ExportLink } from '../../types';

/** JSON-ответ mock-бэкенда для GET /export/file/:token. */
export interface ExportFilePayload {
  filename: string;
  mimeType: string;
  content: string;
  /** CSV приходит текстом, PDF — base64-строками. */
  encoding?: 'utf8' | 'base64';
  size: number;
  expiresAt: string;
}

export type ExportDownloadMode = 'mock' | 'real';

function decodeBase64(value: string): Uint8Array {
  const binary = window.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function isAbsoluteUrl(value: string): boolean {
  return /^[a-z][a-z\d+.-]*:/i.test(value);
}

/**
 * URL файла из POST /export/report уже содержит /api или /api/v1.
 * Его нужно присоединять к origin API, а не к origin веб-приложения.
 */
export function resolveExportFileUrl(
  url: string,
  apiBase: string = API_BASE,
  origin: string = typeof window !== 'undefined' ? window.location.origin : 'http://localhost',
): string {
  if (isAbsoluteUrl(url)) return url;
  const base = new URL(apiBase, origin);
  return new URL(url, base.origin).toString();
}

/** Достаёт capability-токен из относительного или абсолютного URL mock-файла. */
export function exportTokenFromUrl(url: string): string {
  const match = /\/export\/file\/([^/?#]+)/.exec(url);
  if (match) return decodeURIComponent(match[1]);
  const path = url.split(/[?#]/)[0] ?? '';
  return decodeURIComponent(path.slice(path.lastIndexOf('/') + 1));
}

/** Разбирает filename/filename* из Content-Disposition. */
export function filenameFromContentDisposition(value: string | null): string | null {
  if (!value) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(value);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return encoded[1].trim().replace(/^"|"$/g, '');
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(value);
  return plain?.[1]?.trim() ?? null;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    // jsdom может не реализовывать revokeObjectURL; в браузере метод есть.
    if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(blobUrl);
  }, 1000);
}

async function downloadMockFile(link: ExportLink): Promise<void> {
  const response = await http.get<ExportFilePayload>(
    '/export/file/' + encodeURIComponent(exportTokenFromUrl(link.url)),
  );
  if (!response.success || !response.data) {
    throw new Error(response.message || 'Ссылка на файл недействительна или истекла.');
  }
  const file = response.data;
  const content =
    file.encoding === 'base64' ? decodeBase64(file.content) : new TextEncoder().encode(file.content);
  triggerBlobDownload(new Blob([content], { type: file.mimeType }), file.filename || link.filename || 'otchet');
}

async function downloadRealFile(link: ExportLink): Promise<void> {
  const target = resolveExportFileUrl(link.url);
  let response: Response;
  try {
    response = await fetch(target);
  } catch {
    throw new Error('Не удалось скачать файл отчёта. Проверьте соединение с сервером.');
  }

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(
        'Срок действия ссылки истёк или ссылка недействительна. Сформируйте отчёт заново.',
      );
    }
    throw new Error(
      'Не удалось скачать файл отчёта (HTTP ' +
        response.status +
        '). Сформируйте ссылку заново.',
    );
  }

  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    throw new Error('Сервер вернул некорректный файл отчёта. Сформируйте ссылку заново.');
  }

  const filename =
    link.filename ||
    filenameFromContentDisposition(response.headers.get('Content-Disposition')) ||
    'otchet';
  triggerBlobDownload(blob, filename);
}

/**
 * Скачивание файла по временной ссылке.
 * real: fetch(url).blob(); mock: JSON/base64 через mock-бэкенд.
 */
export async function downloadExportFile(
  link: ExportLink,
  mode: ExportDownloadMode,
): Promise<void> {
  if (mode === 'mock') return downloadMockFile(link);
  return downloadRealFile(link);
}
