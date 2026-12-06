import './Spinner.css';

export type SpinnerSize = 'sm' | 'md' | 'lg';

export interface SpinnerProps {
  size?: SpinnerSize | number;
  className?: string;
  label?: string;
}

export function Spinner({ size = 'md', className, label = 'Загрузка' }: SpinnerProps) {
  const numeric = typeof size === 'number';
  const classes = [
    'ui-spinner',
    numeric ? 'ui-spinner--custom' : 'ui-spinner--' + size,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={classes}
      style={numeric ? { width: size, height: size } : undefined}
      role="status"
      aria-label={label}
    />
  );
}
