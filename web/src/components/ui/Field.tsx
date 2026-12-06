import type { ReactNode } from 'react';
import './Field.css';

export interface FieldProps {
  label?: ReactNode;
  error?: string | null;
  hint?: string;
  required?: boolean;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}

export function Field({ label, error, hint, required, htmlFor, children, className }: FieldProps) {
  return (
    <div className={['ui-field', className ?? ''].filter(Boolean).join(' ')}>
      {label !== undefined ? (
        <label className="ui-field__label" htmlFor={htmlFor}>
          {label}
          {required ? (
            <span className="ui-field__required" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <span className="ui-field__error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="ui-field__hint">{hint}</span>
      ) : null}
    </div>
  );
}
