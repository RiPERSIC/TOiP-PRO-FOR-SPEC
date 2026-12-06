import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconAlert, IconBell, IconCheck, IconX } from './icons';
import './Toast.css';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

export interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  warning: (message: string) => void;
  show: (kind: ToastKind, message: string, duration?: number) => void;
  dismiss: (id: number) => void;
}

interface ToastContextValue extends ToastApi {
  toasts: ToastItem[];
}

const ToastContext = createContext<ToastContextValue | null>(null);

function ToastIcon({ kind }: { kind: ToastKind }) {
  if (kind === 'success') return <IconCheck size={18} />;
  if (kind === 'error' || kind === 'warning') return <IconAlert size={18} />;
  return <IconBell size={18} />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const sequence = useRef(0);
  const timers = useRef<Map<number, number>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (kind: ToastKind, message: string, duration = 4000) => {
      sequence.current += 1;
      const id = sequence.current;
      setToasts((current) => [...current, { id, kind, message }]);
      if (duration > 0) {
        const timer = window.setTimeout(() => dismiss(id), duration);
        timers.current.set(id, timer);
      }
    },
    [dismiss],
  );

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      activeTimers.forEach((timer) => window.clearTimeout(timer));
      activeTimers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toasts,
      show,
      dismiss,
      success: (message: string) => show('success', message),
      error: (message: string) => show('error', message),
      info: (message: string) => show('info', message),
      warning: (message: string) => show('warning', message),
    }),
    [toasts, show, dismiss],
  );

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast должен использоваться внутри ToastProvider.');
  return context;
}

export function ToastHost() {
  const context = useContext(ToastContext);
  if (!context || typeof document === 'undefined') return null;

  return createPortal(
    <div className="ui-toast-host" role="region" aria-label="Уведомления" aria-live="polite">
      {context.toasts.map((toast) => (
        <div
          key={toast.id}
          className={'ui-toast ui-toast--' + toast.kind}
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          <span className="ui-toast__icon" aria-hidden="true">
            <ToastIcon kind={toast.kind} />
          </span>
          <span className="ui-toast__message">{toast.message}</span>
          <button
            type="button"
            className="ui-toast__close"
            onClick={() => context.dismiss(toast.id)}
            aria-label="Закрыть уведомление"
          >
            <IconX size={15} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
