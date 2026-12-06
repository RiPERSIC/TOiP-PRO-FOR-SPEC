import { Button } from './Button';
import { IconAlert, IconRefresh } from './icons';
import './ErrorState.css';

export interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  title?: string;
  className?: string;
}

export function ErrorState({
  message,
  onRetry,
  title = 'Не удалось загрузить данные',
  className,
}: ErrorStateProps) {
  return (
    <div className={['ui-error', className ?? ''].filter(Boolean).join(' ')} role="alert">
      <span className="ui-error__icon" aria-hidden="true">
        <IconAlert size={26} />
      </span>
      <div className="ui-error__title">{title}</div>
      <div className="ui-error__message">{message}</div>
      {onRetry ? (
        <Button variant="secondary" size="sm" icon={<IconRefresh size={15} />} onClick={onRetry}>
          Повторить
        </Button>
      ) : null}
    </div>
  );
}
