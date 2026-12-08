import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Checkbox,
  DataTable,
  ErrorState,
  ImportModal,
  Input,
} from '../../../components/ui';
import type { Column } from '../../../components/ui';
import { IconPencil, IconPlus, IconSearch, IconUpload } from '../../../components/ui/icons';
import { useApiQuery } from '../../../hooks/useApiQuery';
import type { Material } from '../../../types';
import { formatMoney, formatNumber } from '../../../utils/format';
import { MaterialFormModal } from './MaterialFormModal';

interface MaterialsTabProps {
  canEdit: boolean;
}

function quantityDigits(value: number): number {
  return Number.isInteger(value) ? 0 : 2;
}

/** Вкладка «Материалы»: остатки, низкий запас, локальные правки демо-режима. */
export function MaterialsTab({ canEdit }: MaterialsTabProps) {
  const { data, loading, error, refresh } = useApiQuery<Material[]>('/materials');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);

  const allMaterials = useMemo(() => data ?? [], [data]);

  const lowCount = useMemo(
    () => allMaterials.filter((material) => material.quantity <= material.minQuantity).length,
    [allMaterials],
  );

  const visible = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return allMaterials.filter((material) => {
      if (lowOnly && material.quantity > material.minQuantity) return false;
      if (!normalized) return true;
      return (
        material.name + ' ' + material.code + ' ' + material.storagePlace + ' ' + material.unit
      )
        .toLowerCase()
        .includes(normalized);
    });
  }, [allMaterials, lowOnly, search]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (material: Material) => {
    setEditing(material);
    setFormOpen(true);
  };

  const handleSaved = () => {
    refresh();
  };

  const columns: Column<Material>[] = [
    {
      key: 'code',
      header: 'Код',
      width: 100,
      sortValue: (row) => row.code,
      render: (row) => <span className="ref-code">{row.code}</span>,
    },
    {
      key: 'name',
      header: 'Наименование',
      sortValue: (row) => row.name,
      render: (row) => (
        <div className="ref-name-cell">
          <span className="ref-name-cell__title">{row.name}</span>
          {row.supplier ? <span className="ref-name-cell__sub">{row.supplier}</span> : null}
        </div>
      ),
    },
    {
      key: 'unit',
      header: 'Ед.',
      width: 70,
      align: 'center',
      render: (row) => <span className="muted">{row.unit}</span>,
    },
    {
      key: 'quantity',
      header: 'Остаток',
      width: 150,
      align: 'right',
      sortValue: (row) => row.quantity,
      render: (row) => {
        const low = row.quantity <= row.minQuantity;
        return (
          <div className="ref-stock-cell">
            <span className={low ? 'ref-stock ref-stock--low' : 'ref-stock'}>
              {formatNumber(row.quantity, quantityDigits(row.quantity))}
            </span>
            {low ? (
              <Badge color="red" title="Остаток не выше минимального">
                мало
              </Badge>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'minQuantity',
      header: 'Мин. остаток',
      width: 120,
      align: 'right',
      sortValue: (row) => row.minQuantity,
      render: (row) => (
        <span className="muted">{formatNumber(row.minQuantity, quantityDigits(row.minQuantity))}</span>
      ),
    },
    {
      key: 'price',
      header: 'Цена',
      width: 120,
      align: 'right',
      sortValue: (row) => row.price,
      render: (row) => <span className="ref-price">{formatMoney(row.price)}</span>,
    },
    {
      key: 'storagePlace',
      header: 'Склад',
      width: 130,
      sortValue: (row) => row.storagePlace,
      render: (row) => <span>{row.storagePlace}</span>,
    },
  ];

  if (canEdit) {
    columns.push({
      key: 'actions',
      header: 'Действия',
      width: 130,
      align: 'right',
      render: (row) => (
        <Button
          variant="ghost"
          size="sm"
          icon={<IconPencil size={14} />}
          onClick={() => openEdit(row)}
        >
          Изменить
        </Button>
      ),
    });
  }

  const emptyText =
    allMaterials.length === 0
      ? 'Справочник материалов пуст'
      : lowOnly || search.trim()
        ? 'По выбранным условиям материалы не найдены'
        : 'Нет материалов';

  return (
    <div className="ref-tab">
      <div className="ref-tab-head">
        <div>
          <h2 className="ref-tab-title">Материалы и запасные части</h2>
          <p className="ref-tab-subtitle">
            {loading && !data
              ? 'Загрузка номенклатуры…'
              : formatNumber(allMaterials.length) +
                ' позиций · с низким остатком ' +
                formatNumber(lowCount)}
          </p>
        </div>
        {canEdit ? (
          <div className="ref-tab-actions">
            <Button
              variant="secondary"
              icon={<IconUpload size={16} />}
              onClick={() => setImportOpen(true)}
            >
              Импорт
            </Button>
            <Button icon={<IconPlus size={16} />} onClick={openCreate}>
              Добавить материал
            </Button>
          </div>
        ) : null}
      </div>

      <div className="ref-toolbar">
        <div className="ref-toolbar__left">
          <div className="ref-search">
            <span className="ref-search__icon" aria-hidden="true">
              <IconSearch size={16} />
            </span>
            <Input
              className="ref-search__input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Поиск по коду, наименованию или складу"
              aria-label="Поиск материалов"
            />
          </div>
          <Checkbox
            checked={lowOnly}
            onChange={setLowOnly}
            label={'Только с низким остатком (' + formatNumber(lowCount) + ')'}
          />
        </div>
        <span className="ref-toolbar__summary">
          Показано {formatNumber(visible.length)} из {formatNumber(allMaterials.length)}
        </span>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <DataTable<Material>
          columns={columns}
          rows={visible}
          loading={loading}
          emptyText={emptyText}
          rowKey={(row) => row.id}
          rowClassName={(row) => (row.quantity <= row.minQuantity ? 'ref-row--low' : '')}
        />
      )}

      <MaterialFormModal
        open={formOpen}
        item={editing}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
      />

      <ImportModal
        open={importOpen}
        entity="materials"
        onClose={() => setImportOpen(false)}
        onImported={refresh}
      />
    </div>
  );
}
