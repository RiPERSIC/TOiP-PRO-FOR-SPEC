import { useEffect, useRef, useState } from 'react';
import { Button, useToast } from '../../../components/ui';
import { IconChart, IconDownload, IconFileText } from '../../../components/ui/icons';

export interface ExportMenuProps {
  onPng?: () => void | Promise<void>;
  onCsv?: () => void | Promise<void>;
  onPdf: () => void;
  label?: string;
}

/** Компактное меню экспорта блока: PNG графика, CSV таблицы, PDF блока. */
export function ExportMenu({ onPng, onCsv, onPdf, label = 'Экспорт' }: ExportMenuProps) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const run = (action: (() => void | Promise<void>) | undefined) => {
    if (!action) return;
    setOpen(false);
    Promise.resolve()
      .then(action)
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : 'Не удалось выполнить экспорт.');
      });
  };

  return (
    <div className="an-export no-print" ref={rootRef}>
      <Button
        variant="ghost"
        size="sm"
        icon={<IconDownload size={15} />}
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Экспорт блока"
      >
        {label}
      </Button>
      {open ? (
        <div className="an-export__menu" role="menu">
          {onPng ? (
            <button
              type="button"
              role="menuitem"
              className="an-export__item"
              onClick={() => run(onPng)}
            >
              <span className="an-export__item-icon">
                <IconChart size={15} />
              </span>
              PNG графика
            </button>
          ) : null}
          {onCsv ? (
            <button
              type="button"
              role="menuitem"
              className="an-export__item"
              onClick={() => run(onCsv)}
            >
              <span className="an-export__item-icon">
                <IconDownload size={15} />
              </span>
              CSV таблицы
            </button>
          ) : null}
          <button type="button" role="menuitem" className="an-export__item" onClick={() => run(onPdf)}>
            <span className="an-export__item-icon">
              <IconFileText size={15} />
            </span>
            PDF блока
          </button>
        </div>
      ) : null}
    </div>
  );
}
