import type { ReactNode } from 'react';
import './Checkbox.css';

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
  id?: string;
  name?: string;
  className?: string;
}

export function Checkbox({ checked, onChange, label, disabled, id, name, className }: CheckboxProps) {
  return (
    <label
      className={[
        'ui-checkbox',
        disabled ? 'ui-checkbox--disabled' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <input
        className="ui-checkbox__input"
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        disabled={disabled}
        id={id}
        name={name}
      />
      {label !== undefined ? <span className="ui-checkbox__label">{label}</span> : null}
    </label>
  );
}
