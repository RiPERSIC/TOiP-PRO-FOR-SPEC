import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Button, Card, Checkbox, Field, Input, Select } from '../../../components/ui';
import {
  IconChevronDown,
  IconFilter,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconX,
} from '../../../components/ui/icons';
import { useApiQuery } from '../../../hooks/useApiQuery';
import type { Equipment, Paginated } from '../../../types';
import {
  PERIOD_OPTIONS,
  WORKSHOPS,
  WORK_ORDER_TYPE_OPTIONS,
  formatPeriodLabel,
  workshopShortName,
} from './types';
import type {
  AnalyticsFilterValues,
  AnalyticsPeriod,
  SavedAnalyticsFilter,
} from './types';

export interface FilterPanelProps {
  draft: AnalyticsFilterValues;
  loading: boolean;
  saved: SavedAnalyticsFilter[];
  onChange: (patch: Partial<AnalyticsFilterValues>) => void;
  onPeriodChange: (period: AnalyticsPeriod) => void;
  onApply: () => void;
  onReset: () => void;
  onSave: () => void;
  onApplySaved: (filter: SavedAnalyticsFilter) => void;
  onDeleteSaved: (id: string) => void;
}

function useOutsideClose(
  ref: RefObject<HTMLDivElement>,
  onClose: () => void,
  active: boolean,
): void {
  useEffect(() => {
    if (!active) return;
    const handlePointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [active, onClose, ref]);
}

/** Панель фильтров аналитики: период, цеха, тип заявок, оборудование, сохранённые наборы. */
export function FilterPanel({
  draft,
  loading,
  saved,
  onChange,
  onPeriodChange,
  onApply,
  onReset,
  onSave,
  onApplySaved,
  onDeleteSaved,
}: FilterPanelProps) {
  const [workshopsOpen, setWorkshopsOpen] = useState(false);
  const [equipmentOpen, setEquipmentOpen] = useState(false);
  const [equipmentText, setEquipmentText] = useState(draft.equipmentLabel);
  const [equipmentSearch, setEquipmentSearch] = useState('');
  const workshopsRef = useRef<HTMLDivElement>(null);
  const equipmentRef = useRef<HTMLDivElement>(null);

  useOutsideClose(workshopsRef, () => setWorkshopsOpen(false), workshopsOpen);
  useOutsideClose(equipmentRef, () => setEquipmentOpen(false), equipmentOpen);

  useEffect(() => {
    if (draft.equipmentId && equipmentText === draft.equipmentLabel) {
      setEquipmentSearch('');
      return;
    }
    const timer = window.setTimeout(() => setEquipmentSearch(equipmentText.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [equipmentText, draft.equipmentId, draft.equipmentLabel]);

  useEffect(() => {
    if (draft.equipmentId) {
      setEquipmentText(draft.equipmentLabel);
    } else if (!draft.equipmentLabel) {
      setEquipmentText('');
    }
  }, [draft.equipmentId, draft.equipmentLabel]);

  const equipmentQuery = useApiQuery<Paginated<Equipment>>(equipmentOpen ? '/equipment' : null, {
    query: { search: equipmentSearch || undefined, pageSize: 8 },
  });
  const equipmentOptions = equipmentQuery.data?.items ?? [];

  const toggleWorkshop = (workshopId: string, checked: boolean) => {
    if (draft.workshopIds.length === 0) {
      if (!checked) {
        onChange({
          workshopIds: WORKSHOPS.map((workshop) => workshop.id).filter((id) => id !== workshopId),
        });
      }
      return;
    }
    const current = draft.workshopIds;
    const next = checked
      ? Array.from(new Set([...current, workshopId]))
      : current.filter((id) => id !== workshopId);
    onChange({ workshopIds: next.length === WORKSHOPS.length ? [] : next });
  };

  const selectEquipment = (item: Equipment) => {
    const label = item.name + ' · ' + item.model;
    onChange({ equipmentId: item.id, equipmentLabel: label });
    setEquipmentText(label);
    setEquipmentSearch('');
    setEquipmentOpen(false);
  };

  const clearEquipment = () => {
    onChange({ equipmentId: '', equipmentLabel: '' });
    setEquipmentText('');
    setEquipmentSearch('');
    setEquipmentOpen(false);
  };

  const workshopLabel =
    draft.workshopIds.length === 0
      ? 'Все цеха'
      : draft.workshopIds.length === 1
        ? workshopShortName(draft.workshopIds[0])
        : 'Выбрано цехов: ' + draft.workshopIds.length;

  return (
    <div className="an-filters-wrap">
      {saved.length > 0 ? (
        <div className="an-saved">
          <span className="an-saved__label">
            <IconFilter size={14} />
            Сохранённые фильтры
          </span>
          <div className="an-saved__list">
            {saved.map((item) => (
              <span className="an-chip" key={item.id}>
                <button
                  type="button"
                  className="an-chip__main"
                  onClick={() => onApplySaved(item)}
                  title={'Применить: ' + formatPeriodLabel(item.filters.from, item.filters.to)}
                >
                  {item.name}
                </button>
                <button
                  type="button"
                  className="an-chip__remove"
                  onClick={() => onDeleteSaved(item.id)}
                  aria-label={'Удалить фильтр «' + item.name + '»'}
                  title="Удалить сохранённый фильтр"
                >
                  <IconX size={13} />
                </button>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <Card
        className="an-filters-card"
        title="Фильтры аналитики"
        subtitle="Период, цеха, тип заявок и оборудование — применяются ко всем блокам"
        actions={
          <span className="an-filters-card__period">{formatPeriodLabel(draft.from, draft.to)}</span>
        }
      >
        <div className="an-filters">
          <Field label="Диапазон" htmlFor="an-period">
            <Select
              id="an-period"
              value={draft.period}
              onChange={(value) => onPeriodChange(value as AnalyticsPeriod)}
              options={PERIOD_OPTIONS}
            />
          </Field>

          <Field label="С" htmlFor="an-from">
            <Input
              id="an-from"
              type="date"
              value={draft.from}
              max={draft.to || undefined}
              onChange={(event) => onChange({ from: event.target.value })}
            />
          </Field>

          <Field label="По" htmlFor="an-to">
            <Input
              id="an-to"
              type="date"
              value={draft.to}
              min={draft.from || undefined}
              onChange={(event) => onChange({ to: event.target.value })}
            />
          </Field>

          <Field label="Цеха" hint="Можно выбрать несколько">
            <div className="an-multiselect" ref={workshopsRef}>
              <button
                type="button"
                className="an-multiselect__control"
                onClick={() => setWorkshopsOpen((value) => !value)}
                aria-expanded={workshopsOpen}
                aria-controls="an-workshops-menu"
              >
                <span
                  className={
                    'an-multiselect__value' + (draft.workshopIds.length === 0 ? ' is-placeholder' : '')
                  }
                >
                  {workshopLabel}
                </span>
                <IconChevronDown size={15} />
              </button>
              {workshopsOpen ? (
                <div
                  id="an-workshops-menu"
                  className="an-multiselect__menu"
                  role="group"
                  aria-label="Выбор цехов"
                >
                  <div className="an-multiselect__all">
                    <Checkbox
                      checked={draft.workshopIds.length === 0}
                      onChange={() => onChange({ workshopIds: [] })}
                      label="Все цеха"
                    />
                  </div>
                  {WORKSHOPS.map((workshop) => (
                    <div className="an-multiselect__option" key={workshop.id}>
                      <Checkbox
                        checked={
                          draft.workshopIds.length === 0 || draft.workshopIds.includes(workshop.id)
                        }
                        onChange={(checked) => toggleWorkshop(workshop.id, checked)}
                        label={
                          <span className="an-multiselect__option-label">
                            <span>{workshop.shortName}</span>
                            <span className="an-multiselect__option-sub">{workshop.name.split(' · ')[1]}</span>
                          </span>
                        }
                      />
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </Field>

          <Field label="Тип заявок" htmlFor="an-type">
            <Select
              id="an-type"
              value={draft.workOrderType}
              onChange={(value) =>
                onChange({ workOrderType: value as AnalyticsFilterValues['workOrderType'] })
              }
              options={WORK_ORDER_TYPE_OPTIONS}
            />
          </Field>

          <Field
            label="Оборудование"
            hint={draft.equipmentId ? 'Выбрано: ' + draft.equipmentLabel : 'Начните вводить название или инв. №'}
          >
            <div className="an-autocomplete" ref={equipmentRef}>
              <div className="an-autocomplete__wrap">
                <Input
                  className="an-autocomplete__input"
                  value={equipmentText}
                  onChange={(event) => {
                    setEquipmentText(event.target.value);
                    if (draft.equipmentId) onChange({ equipmentId: '' });
                    setEquipmentOpen(true);
                  }}
                  onFocus={() => setEquipmentOpen(true)}
                  placeholder="Название, модель или инв. №"
                  aria-label="Фильтр по оборудованию"
                  autoComplete="off"
                />
                {draft.equipmentId ? (
                  <button
                    type="button"
                    className="an-autocomplete__clear"
                    onClick={clearEquipment}
                    aria-label="Сбросить выбранное оборудование"
                    title="Сбросить оборудование"
                  >
                    <IconX size={14} />
                  </button>
                ) : (
                  <span className="an-autocomplete__icon" aria-hidden="true">
                    <IconSearch size={15} />
                  </span>
                )}
              </div>
              {equipmentOpen ? (
                <div className="an-autocomplete__menu">
                  {equipmentQuery.loading ? (
                    <div className="an-autocomplete__state">Поиск…</div>
                  ) : equipmentQuery.error ? (
                    <div className="an-autocomplete__state is-error">{equipmentQuery.error}</div>
                  ) : equipmentOptions.length === 0 ? (
                    <div className="an-autocomplete__state">Ничего не найдено</div>
                  ) : (
                    equipmentOptions.map((item) => (
                      <button
                        type="button"
                        className="an-autocomplete__item"
                        key={item.id}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => selectEquipment(item)}
                      >
                        <span className="an-autocomplete__item-name">{item.name}</span>
                        <span className="an-autocomplete__item-meta">
                          {item.model} · {item.inventoryNumber} · {workshopShortName(item.workshopId)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          </Field>
        </div>

        <div className="an-filters__actions">
          <Button icon={<IconFilter size={15} />} loading={loading} onClick={onApply}>
            Применить
          </Button>
          <Button variant="secondary" icon={<IconRefresh size={15} />} onClick={onReset}>
            Сбросить
          </Button>
          <Button variant="ghost" icon={<IconPlus size={15} />} onClick={onSave}>
            Сохранить фильтр
          </Button>
          <span className="an-filters__hint">
            Сохранённые наборы хранятся в браузере и доступны над панелью
          </span>
        </div>
      </Card>
    </div>
  );
}
