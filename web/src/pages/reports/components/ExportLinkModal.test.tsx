import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { ExportLink } from '../../../types';
import { downloadExportFile } from '../exportDownload';
import { ExportLinkModal } from './ExportLinkModal';

vi.mock('../exportDownload', () => ({
  downloadExportFile: vi.fn(),
}));

const downloadMock = vi.mocked(downloadExportFile);

const LINK: ExportLink = {
  url: '/api/v1/export/file/token-123',
  expiresAt: new Date(Date.now() + 15_000).toISOString(),
  filename: 'report.pdf',
  mimeType: 'application/pdf',
  size: 4,
  downloadMode: 'binary',
};

function renderModal(overrides: Partial<ComponentProps<typeof ExportLinkModal>> = {}) {
  return render(
    <ExportLinkModal
      open
      link={LINK}
      loading={false}
      error={null}
      onClose={vi.fn()}
      onRetry={vi.fn()}
      {...overrides}
    />,
  );
}

describe('ExportLinkModal', () => {
  beforeEach(() => {
    downloadMock.mockReset();
    downloadMock.mockResolvedValue(undefined);
  });

  it('в реальном режиме скачивает файл через binary-транспорт', async () => {
    renderModal({ mode: 'real' });

    fireEvent.click(screen.getByRole('button', { name: 'Скачать файл' }));

    await waitFor(() => {
      expect(downloadMock).toHaveBeenCalledWith(LINK, 'real');
    });
  });

  it('в mock-режиме использует JSON/base64-транспорт', async () => {
    renderModal({ mode: 'mock' });

    fireEvent.click(screen.getByRole('button', { name: 'Скачать файл' }));

    await waitFor(() => {
      expect(downloadMock).toHaveBeenCalledWith(LINK, 'mock');
    });
  });

  it('показывает ошибку 404 и предлагает повторить формирование ссылки', async () => {
    const onRetry = vi.fn();
    downloadMock.mockRejectedValue(
      new Error('Срок действия ссылки истёк или ссылка недействительна. Сформируйте отчёт заново.'),
    );
    renderModal({ mode: 'real', onRetry });

    fireEvent.click(screen.getByRole('button', { name: 'Скачать файл' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Срок действия ссылки истёк или ссылка недействительна. Сформируйте отчёт заново.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('очищает ошибку скачивания при появлении новой ссылки', async () => {
    downloadMock.mockRejectedValue(new Error('Ссылка недействительна.'));
    const view = renderModal({ mode: 'real' });

    fireEvent.click(screen.getByRole('button', { name: 'Скачать файл' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка недействительна.');

    view.rerender(
      <ExportLinkModal
        open
        link={{ ...LINK, url: '/api/v1/export/file/token-456' }}
        loading={false}
        error={null}
        onClose={vi.fn()}
        onRetry={vi.fn()}
        mode="real"
      />,
    );

    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
