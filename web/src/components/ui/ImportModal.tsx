import { useEffect, useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import { ApiError, http } from '../../api/client';
import {
  describeApiError,
  importErrorsFromError,
} from '../../api/errors';
import type { ImportRowError } from '../../api/errors';
import { Button, Modal, useToast } from '../../components/ui';
import { IconUpload } from '../../components/ui/icons';
import './ImportModal.css';

export type ImportEntity = 'equipment' | 'materials';

interface ImportResponse {
  imported: number;
  ids?: string[];
  errors?: unknown[];
}

interface ImportModalProps {
  open: boolean;
  entity: ImportEntity;
  onClose: () => void;
  /** Вызывается после успешного импорта — список нужно перезапросить. */
  onImported: () => void;
}

const ENTITY_TITLES: Record<ImportEntity, string> = {
  equipment: 'оборудования',
  materials: 'материалов',
};

const ENTITY_COLUMNS: Record<ImportEntity, string> = {
  equipment:
    'Обязательные колонки: name, model, workshopId, commissioningDate. Необязательные: inventoryNumber, factoryNumber, startDate, location, status, manufacturer, warrantyUntil, passportUrl, runningHours.',
  materials:
    'Обязательные колонки: name, unit, quantity, minQuantity, price. Необязательные: code, storagePlace, supplier.',
};

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.csv', '.xlsx'];

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot).toLowerCase();
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' Б';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1).replace('.', ',') + ' КБ';
  return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' МБ';
}

/** Импорт CSV/XLSX в справочник оборудования или материалов. */
export function ImportModal({ open, entity, onClose, onImported }: ImportModalProps) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<ImportRowError[]>([]);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setFileError(null);
    setSubmitError(null);
    setRowErrors([]);
    setUploading(false);
    if (inputRef.current) inputRef.current.value = '';
  }, [open, entity]);

  const selectFile = (next: File | null) => {
    setSubmitError(null);
    setRowErrors([]);
    if (!next) {
      setFile(null);
      setFileError(null);
      return;
    }
    const extension = extensionOf(next.name);
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setFile(null);
      setFileError('Поддерживаются только файлы .csv и .xlsx.');
      return;
    }
    if (next.size === 0) {
      setFile(null);
      setFileError('Файл пуст. Выберите файл с данными.');
      return;
    }
    if (next.size > MAX_FILE_SIZE) {
      setFile(null);
      setFileError('Файл больше 5 МБ. Разделите импорт на несколько частей.');
      return;
    }
    setFile(next);
    setFileError(null);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    if (uploading) return;
    const dropped = event.dataTransfer.files?.[0] ?? null;
    if (inputRef.current && dropped) {
      const transfer = new DataTransfer();
      transfer.items.add(dropped);
      inputRef.current.files = transfer.files;
    }
    selectFile(dropped);
  };

  const handleSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!file) {
      setFileError('Выберите файл для импорта.');
      return;
    }

    setUploading(true);
    setSubmitError(null);
    setRowErrors([]);
    try {
      const formData = new FormData();
      formData.append('file', file, file.name);
      const response = await http.upload<ImportResponse>('/import/' + entity, formData);
      if (!response.success || !response.data) {
        throw new ApiError(
          response.message || 'Не удалось импортировать файл.',
          400,
          response.error_code,
          response.details,
        );
      }
      toast.success(
        response.message ||
          'Импортировано записей: ' + response.data.imported + '.',
      );
      onImported();
      onClose();
    } catch (error) {
      setSubmitError(describeApiError(error, 'Не удалось импортировать файл.'));
      setRowErrors(importErrorsFromError(error));
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 0) {
        toast.error(describeApiError(error, 'Не удалось импортировать файл.'));
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={uploading ? () => undefined : onClose}
      title={'Импорт ' + ENTITY_TITLES[entity]}
      size="md"
      closeOnBackdrop={!uploading}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={uploading}>
            Отмена
          </Button>
          <Button
            type="submit"
            form="catalog-import-form"
            icon={<IconUpload size={16} />}
            loading={uploading}
            disabled={!file}
          >
            Импортировать
          </Button>
        </>
      }
    >
      <form id="catalog-import-form" className="catalog-import" onSubmit={handleSubmit}>
        <p className="catalog-import__lead">
          Загрузите файл CSV или XLSX. Импорт выполняется целиком: при ошибке в любой
          строке данные не сохраняются.
        </p>

        <label
          className={
            'catalog-import__drop' +
            (fileError ? ' is-invalid' : '') +
            (file ? ' has-file' : '')
          }
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx"
            disabled={uploading}
            onChange={(event) => selectFile(event.target.files?.[0] ?? null)}
          />
          <span className="catalog-import__drop-icon" aria-hidden="true">
            <IconUpload size={22} />
          </span>
          <span className="catalog-import__drop-title">
            {file ? file.name : 'Выберите файл или перетащите его сюда'}
          </span>
          <span className="catalog-import__drop-meta">
            {file
              ? formatFileSize(file.size) + ' · ' + file.name.slice(file.name.lastIndexOf('.') + 1).toUpperCase()
              : 'CSV или XLSX · до 5 МБ'}
          </span>
        </label>

        {fileError ? (
          <div className="catalog-import__error" role="alert">
            {fileError}
          </div>
        ) : null}

        <p className="catalog-import__hint">{ENTITY_COLUMNS[entity]}</p>

        {submitError ? (
          <div className="catalog-import__error" role="alert">
            {submitError}
          </div>
        ) : null}

        {rowErrors.length > 0 ? (
          <div className="catalog-import__rows">
            <div className="catalog-import__rows-head">
              Ошибки в строках: {rowErrors.length}
            </div>
            <ul>
              {rowErrors.map((error, index) => (
                <li key={index}>
                  <span className="catalog-import__row-no">
                    {error.row === null ? 'Строка' : 'Строка ' + error.row}
                  </span>
                  <span>{error.message}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
