import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../api/client';
import type { ExportLink } from '../../types';
import { loginAs, resetMockDb } from '../../test/mockTestUtils';
import {
  downloadExportFile,
  exportTokenFromUrl,
  filenameFromContentDisposition,
  resolveExportFileUrl,
} from './exportDownload';

function makeLink(overrides: Partial<ExportLink> = {}): ExportLink {
  return {
    url: '/api/v1/export/file/token-123',
    expiresAt: new Date(Date.now() + 15_000).toISOString(),
    filename: 'report.pdf',
    mimeType: 'application/pdf',
    size: 4,
    downloadMode: 'binary',
    ...overrides,
  };
}

interface FakeResponse {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string | null };
  blob: () => Promise<Blob>;
}

function fakeResponse(
  status: number,
  options: { contentDisposition?: string; blob?: Blob } = {},
): FakeResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) =>
        name.toLowerCase() === 'content-disposition' ? (options.contentDisposition ?? null) : null,
    },
    blob: () => Promise.resolve(options.blob ?? new Blob(['pdf'], { type: 'application/pdf' })),
  };
}

let restoreObjectUrls: (() => void) | null = null;

function stubObjectUrls(
  createObjectURL: ReturnType<typeof vi.fn>,
  revokeObjectURL: ReturnType<typeof vi.fn>,
): void {
  const target = URL as unknown as Record<string, unknown>;
  const originalCreate = target.createObjectURL;
  const originalRevoke = target.revokeObjectURL;
  target.createObjectURL = createObjectURL;
  target.revokeObjectURL = revokeObjectURL;
  restoreObjectUrls = () => {
    target.createObjectURL = originalCreate;
    target.revokeObjectURL = originalRevoke;
  };
}

afterEach(() => {
  restoreObjectUrls?.();
  restoreObjectUrls = null;
});

describe('exportDownload · URL и заголовки', () => {
  it('присоединяет относительный URL файла к origin API, а не веб-приложения', () => {
    expect(
      resolveExportFileUrl(
        '/api/v1/export/file/token-123',
        'http://localhost:8000/api/v1',
        'http://localhost:5173',
      ),
    ).toBe('http://localhost:8000/api/v1/export/file/token-123');

    expect(
      resolveExportFileUrl('/api/export/file/token-123', '/api', 'http://localhost:8000'),
    ).toBe('http://localhost:8000/api/export/file/token-123');
  });

  it('оставляет абсолютный URL без изменений', () => {
    expect(
      resolveExportFileUrl(
        'https://files.example.ru/report.pdf',
        'http://localhost:8000/api/v1',
        'http://localhost:5173',
      ),
    ).toBe('https://files.example.ru/report.pdf');
  });

  it('извлекает токен из относительного и абсолютного URL', () => {
    expect(exportTokenFromUrl('/export/file/exp-abc')).toBe('exp-abc');
    expect(exportTokenFromUrl('http://localhost:8000/api/v1/export/file/token-123?x=1')).toBe(
      'token-123',
    );
  });

  it('разбирает filename и filename* из Content-Disposition', () => {
    expect(
      filenameFromContentDisposition("attachment; filename*=UTF-8''%D0%BE%D1%82%D1%87%D1%91%D1%82.pdf"),
    ).toBe('отчёт.pdf');
    expect(filenameFromContentDisposition('attachment; filename="report.pdf"')).toBe('report.pdf');
    expect(filenameFromContentDisposition(null)).toBeNull();
  });
});

describe('exportDownload · реальный режим', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('скачивает binary через fetch → Blob и берёт имя из ссылки', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => fakeResponse(200));
    vi.stubGlobal('fetch', fetchMock);
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:report');
    const revokeObjectURL = vi.fn((_url: string) => undefined);
    stubObjectUrls(createObjectURL, revokeObjectURL);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    await downloadExportFile(makeLink(), 'real');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/v1/export/file/token-123');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(createObjectURL.mock.calls[0][0]).toBeInstanceOf(Blob);
  });

  it('при 404 показывает русское сообщение об истёкшей ссылке', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => fakeResponse(404)));

    await expect(downloadExportFile(makeLink(), 'real')).rejects.toThrow(
      'Срок действия ссылки истёк или ссылка недействительна. Сформируйте отчёт заново.',
    );
  });
});

describe('exportDownload · mock-режим', () => {
  beforeEach(() => {
    resetMockDb();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('забирает JSON/base64 из mock-бэкенда и скачивает Blob', async () => {
    await loginAs();
    const response = await http.post<ExportLink>('/export/report', {
      type: 'requests',
      format: 'pdf',
      from: '2027-01-01',
      to: '2027-01-31',
    });
    expect(response.success, response.message).toBe(true);
    const link = response.data;
    expect(link).not.toBeNull();

    const createObjectURL = vi.fn((_blob: Blob) => 'blob:mock-report');
    const revokeObjectURL = vi.fn((_url: string) => undefined);
    stubObjectUrls(createObjectURL, revokeObjectURL);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    await downloadExportFile(link!, 'mock');

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toContain('application/pdf');
  });
});
