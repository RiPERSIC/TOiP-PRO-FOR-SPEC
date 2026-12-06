import type { SelectHTMLAttributes } from 'react';
import { IconChevronDown } from './icons';
import './Select.css';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  invalid?: boolean;
}

export function Select({
  value,
  onChange,
  options,
  placeholder,
  invalid = false,
  className,
  ...rest
}: SelectProps) {
  return (
    <span className={['ui-select', invalid ? 'ui-select--invalid' : '', className ?? ''].filter(Boolean).join(' ')}>
      <select
        className="ui-select__control"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={invalid || undefined}
        {...rest}
      >
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      <span className="ui-select__chevron" aria-hidden="true">
        <IconChevronDown size={16} />
      </span>
    </span>
  );
}
