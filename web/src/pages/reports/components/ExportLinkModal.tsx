import { useEffect, useState } from 'react';
import { USE_MOCK } from '../../../api/client';
import { Button, IconDownload, Modal, Spinner } from '../../../components/ui';
import type { ExportLink } from '../../../types';
import { downloadExportFile } from '../exportDownload';
import type { ExportDownloadMode } from '../exportDownload';

interface ExportLinkModalProps {
  open: boolean;
  link: ExportLink | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onRetry: () => void;
  /** Переопределение режима для тестов; по умолчанию — VITE_USE_MOCK. */
  mode?: ExportDownloadMode;
}

const EXPORT_TTL_SECONDS = 15;

function secondsRemaining(link: ExportLink | null, now: number): number {
  if (!link) return EXPORT_TTL_SECONDS;
  const expires = new Date(link.expiresAt).getTime();
  if (Number.isNaN(expires)) return EXPORT_TTL_SECONDS;
  return Math.max(0, Math.ceil((expires - now) / 1000));
}

/** Модальное окно временной ссылки на файл с обратным отсчётом 15 секунд. */
export function ExportLinkModal({
  open,
  link,
  loading,
  error,
  onClose,
  onRetry,
  mode,
}: ExportLinkModalProps) {
  const [now, setNow] = useState(() => Date.now());
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open, link]);

  useEffect(() => {
    if (!open) {
      setDownloading(false);
      setDownloadError(null);
    }
  }, [open]);

  // Новая ссылка — предыдущая ошибка скачивания больше не актуальна.
  useEffect(() => {
    setDownloadError(null);
  }, [link]);

  const remaining = secondsRemaining(link, now);
  const expired = link !== null && remaining <= 0;
  const progress = Math.max(0, Math.min(100, (remaining / EXPORT_TTL_SECONDS) * 100));

  const handleOpenFile = async () => {
    if (!link || expired || downloading) return;

    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadExportFile(link, mode ?? (USE_MOCK ? 'mock' : 'real'));
    } catch (caught) {
      setDownloadError(
        caught instanceof Error ? caught.message : 'Не удалось скачать файл отчёта.',
      );
    } finally {
      setDownloading(false);
    }
  };

  const shownError = downloadError ?? error;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ссылка на файл отчёта"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Закрыть
          </Button>
          <Button
            variant="primary"
            icon={<IconDownload size={16} />}
            onClick={() => void handleOpenFile()}
            loading={downloading}
            disabled={loading || !link || expired}
          >
            Скачать файл
          </Button>
        </>
      }
    >
      {loading ? (
        <div className="page-reports__export-loading">
          <Spinner size="md" />
          <span>Формируем временную ссылку…</span>
        </div>
      ) : shownError ? (
        <div className="page-reports__export-error">
          <p role="alert">{shownError}</p>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Повторить
          </Button>
        </div>
      ) : link ? (
        <div className="page-reports__export-body">
          <p className="page-reports__export-hint">
            Файл сформирован по параметрам отчёта. Ссылка действует 15 секунд;
            пока она активна, файл можно скачать несколько раз.
          </p>
          <code className="page-reports__export-link mono">{link.url}</code>
          <div
            className={
              'page-reports__countdown' + (expired ? ' is-expired' : '')
            }
            role="status"
            aria-live="polite"
          >
            {expired ? (
              <strong>Срок действия ссылки истёк</strong>
            ) : (
              <span>
                Ссылка действует ещё <strong>{remaining} с</strong>
              </span>
            )}
          </div>
          <div className="page-reports__countdown-track" aria-hidden="true">
            <span
              className="page-reports__countdown-fill"
              style={{ width: progress + '%' }}
            />
          </div>
          {expired ? (
            <p className="page-reports__export-expired-note">
              Чтобы получить новый файл, сформируйте ссылку повторно.
            </p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
