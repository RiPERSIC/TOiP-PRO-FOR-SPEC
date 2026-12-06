import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '../../../components/ui';
import { IconChevronDown, IconSearch } from '../../../components/ui/icons';
import type { Equipment } from '../../../types';

interface EquipmentPickerProps {
  value: string;
  onChange: (equipmentId: string) => void;
  options: Equipment[];
  invalid?: boolean;
  id?: string;
}

/** Выбор оборудования с поиском по наименованию, модели и инвентарному номеру. */
export function EquipmentPicker({
  value,
  onChange,
  options,
  invalid = false,
  id,
}: EquipmentPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = options.find((equipment) => equipment.id === value);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return options;
    return options.filter((equipment) =>
      (equipment.name + ' ' + equipment.model + ' ' + equipment.inventoryNumber + ' ' + equipment.workshopId)
        .toLowerCase()
        .includes(normalized),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    const timer = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const handleSelect = (equipmentId: string) => {
    onChange(equipmentId);
    setOpen(false);
  };

  return (
    <div className="page-schedule-picker" ref={rootRef}>
      <button
        type="button"
        id={id}
        className={[
          'page-schedule-picker__trigger',
          invalid ? 'is-invalid' : '',
          open ? 'is-open' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={selected ? 'page-schedule-picker__value' : 'page-schedule-picker__placeholder'}>
          {selected
            ? selected.name + ' · ' + selected.model + ' · ' + selected.inventoryNumber
            : 'Выберите оборудование'}
        </span>
        <span className="page-schedule-picker__chevron" aria-hidden="true">
          <IconChevronDown size={16} />
        </span>
      </button>

      {open ? (
        <div className="page-schedule-picker__popover">
          <div className="page-schedule-picker__search">
            <span className="page-schedule-picker__search-icon" aria-hidden="true">
              <IconSearch size={15} />
            </span>
            <Input
              ref={searchRef}
              className="page-schedule-picker__search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Наименование, модель или инв. №"
              aria-label="Поиск оборудования"
            />
          </div>
          <div className="page-schedule-picker__list" role="listbox" aria-label="Оборудование">
            {filtered.length === 0 ? (
              <div className="page-schedule-picker__empty">Ничего не найдено</div>
            ) : (
              filtered.map((equipment) => (
                <button
                  key={equipment.id}
                  type="button"
                  role="option"
                  aria-selected={equipment.id === value}
                  className={[
                    'page-schedule-picker__option',
                    equipment.id === value ? 'is-selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => handleSelect(equipment.id)}
                >
                  <span className="page-schedule-picker__option-name">{equipment.name}</span>
                  <span className="page-schedule-picker__option-meta">
                    {equipment.inventoryNumber} · {equipment.model} · {equipment.workshopId}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
