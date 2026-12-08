import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, http } from '../../api/client';
import { ToastProvider } from './Toast';
import { ImportModal } from './ImportModal';

vi.mock('../../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/client')>();
  return {
    ...actual,
    http: {
      ...actual.http,
      upload: vi.fn(),
    },
  };
});

const uploadMock = vi.mocked(http.upload);

function renderModal(onImported = vi.fn(), onClose = vi.fn()) {
  const view = render(
    <ToastProvider>
      <ImportModal
        open
        entity="materials"
        onClose={onClose}
        onImported={onImported}
      />
    </ToastProvider>,
  );
  // Modal рендерится через portal в document.body, а не в контейнер render().
  const input = document.body.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('Не найден input[type=file]');
  return { ...view, input, onImported, onClose };
}

function chooseFile(input: HTMLInputElement, file: File) {
  fireEvent.change(input, { target: { files: [file] } });
}

describe('ImportModal', () => {
  beforeEach(() => {
    uploadMock.mockReset();
  });

  it('отправляет multipart FormData и обновляет список после успеха', async () => {
    uploadMock.mockResolvedValue({
      success: true,
      data: { imported: 2, ids: ['M-1', 'M-2'], errors: [] },
      message: 'Импортировано записей: 2.',
    });
    const { input, onImported, onClose } = renderModal();

    chooseFile(input, new File(['code,name\nM-1,Масло'], 'materials.csv', { type: 'text/csv' }));
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать' }));

    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(1));
    const [path, formData] = uploadMock.mock.calls[0];
    expect(path).toBe('/import/materials');
    expect(formData).toBeInstanceOf(FormData);
    const sent = formData.get('file');
    expect(sent).toBeInstanceOf(File);
    expect((sent as File).name).toBe('materials.csv');

    await waitFor(() => {
      expect(onImported).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('показывает построчные ошибки и оставляет окно открытым', async () => {
    uploadMock.mockRejectedValue(
      new ApiError('Импорт отменён целиком: исправьте строки', 400, 'VALIDATION_ERROR', [
        { row: 2, message: 'Дубликат кода материала' },
        { row: 4, message: 'Некорректная цена' },
      ]),
    );
    const { input, onImported, onClose } = renderModal();

    chooseFile(input, new File(['...'], 'materials.xlsx'));
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать' }));

    expect(await screen.findByText('Импорт отменён целиком: исправьте строки')).toBeInTheDocument();
    expect(screen.getByText('Дубликат кода материала')).toBeInTheDocument();
    expect(screen.getByText('Строка 2')).toBeInTheDocument();
    expect(screen.getByText('Некорректная цена')).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('не отправляет файл с неподдерживаемым расширением', async () => {
    const { input } = renderModal();

    chooseFile(input, new File(['x'], 'materials.txt', { type: 'text/plain' }));
    expect(
      screen.getByText('Поддерживаются только файлы .csv и .xlsx.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Импортировать' })).toBeDisabled();
    expect(uploadMock).not.toHaveBeenCalled();
  });
});
