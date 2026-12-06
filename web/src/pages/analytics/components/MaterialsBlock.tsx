import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Modal,
} from '../../../components/ui';
import type { Column } from '../../../components/ui';
import type { MaterialUsageRow } from '../../../types';
import { chartToPng, exportToCsv, printBlock } from '../../../utils/export';
import type { ExportColumn } from '../../../utils/export';
import { formatMoney, formatNumber } from '../../../utils/format';
import { BlockSkeleton } from './BlockSkeleton';
import { ExportMenu } from './ExportMenu';
import { ChartTooltip, resolveToken, shortLabel } from './chartKit';
import { exportSuffix } from './types';
import { useBlockQuery } from './useBlockQuery';
import type { QueryParams } from '../../../api/client';

export interface MaterialsBlockProps {
  query: QueryParams;
  refreshToken: number;
  periodLabel: string;
}

interface MaterialHistoryRow {
  number: string;
  quantity: number;
  cost: number;
}

/** Блок 3: расход материалов по стоимости и истории списаний. */
export function MaterialsBlock({ query, refreshToken, periodLabel }: MaterialsBlockProps) {
  const blockRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<MaterialUsageRow | null>(null);

  const materialsQuery = useBlockQuery<MaterialUsageRow[]>(
    '/analytics/materials',
    query,
    refreshToken,
  );
  const rows = materialsQuery.data ?? [];
  const top = rows.slice(0, 10);
  const totalCost = rows.reduce((sum, row) => sum + row.cost, 0);
  const barColor = resolveToken('--primary');
  const topColor = resolveToken('--warning');

  const historyCount = selected ? Math.max(1, selected.workOrderNumbers.length) : 1;
  const historyRows: MaterialHistoryRow[] = selected
    ? selected.workOrderNumbers.map((number) => ({
        number,
        quantity: selected.quantity / historyCount,
        cost: selected.cost / historyCount,
      }))
    : [];

  const columns: Column<MaterialUsageRow>[] = [
    {
      key: 'name',
      header: 'Материал',
      width: '30%',
      sortValue: (row) => row.name,
      searchValue: (row) => row.name + ' ' + row.materialId + ' ' + row.workOrderNumbers.join(' '),
      render: (row) => (
        <span className="an-cell-name">
          <button
            type="button"
            className="an-link-button an-cell-name__main"
            onClick={() => setSelected(row)}
            title="Открыть историю списаний"
          >
            {row.name}
          </button>
          <span className="an-cell-name__sub mono">{row.materialId}</span>
        </span>
      ),
    },
    {
      key: 'quantity',
      header: 'Кол-во',
      width: 120,
      align: 'right',
      sortValue: (row) => row.quantity,
      render: (row) => formatNumber(row.quantity, 2) + ' ' + row.unit,
    },
    {
      key: 'cost',
      header: 'Стоимость',
      width: 130,
      align: 'right',
      sortValue: (row) => row.cost,
      render: (row) => formatMoney(row.cost),
    },
    {
      key: 'budget',
      header: '% бюджета',
      width: 150,
      sortValue: (row) => row.budgetPct,
      render: (row) => (
        <span className="an-pct">
          <span className="an-progress">
            <span
              className="an-progress__fill"
              style={{ width: Math.max(row.cost > 0 ? 2 : 0, Math.min(100, row.budgetPct)) + '%' }}
            />
          </span>
          <span className="an-pct__value">{formatNumber(row.budgetPct, 1)}%</span>
        </span>
      ),
    },
    {
      key: 'orders',
      header: 'Заявки',
      width: '24%',
      render: (row) => (
        <span className="an-links">
          {row.workOrderNumbers.slice(0, 3).map((number) => (
            <Link
              key={number}
              className="an-link mono"
              to={'/work-orders?search=' + encodeURIComponent(number)}
            >
              {number}
            </Link>
          ))}
          {row.workOrderNumbers.length > 3 ? (
            <span className="an-muted">+{row.workOrderNumbers.length - 3}</span>
          ) : null}
          {row.workOrderNumbers.length === 0 ? <span className="an-muted">—</span> : null}
        </span>
      ),
    },
  ];

  const historyColumns: Column<MaterialHistoryRow>[] = [
    {
      key: 'number',
      header: 'Заявка',
      width: 170,
      render: (row) => (
        <Link
          className="an-link mono"
          to={'/work-orders?search=' + encodeURIComponent(row.number)}
        >
          {row.number}
        </Link>
      ),
      sortValue: (row) => row.number,
    },
    {
      key: 'quantity',
      header: 'Кол-во',
      width: 120,
      align: 'right',
      render: (row) => formatNumber(row.quantity, 2) + ' ' + (selected?.unit ?? ''),
      sortValue: (row) => row.quantity,
    },
    {
      key: 'cost',
      header: 'Сумма',
      align: 'right',
      render: (row) => formatMoney(row.cost),
      sortValue: (row) => row.cost,
    },
  ];

  const handleCsv = () => {
    const columnsCsv: ExportColumn<MaterialUsageRow>[] = [
      { key: 'name', header: 'Материал' },
      { key: 'quantity', header: 'Количество' },
      { key: 'unit', header: 'Ед.' },
      { key: 'cost', header: 'Стоимость, ₽' },
      { key: 'budgetPct', header: '% бюджета' },
      {
        key: 'workOrderNumbers',
        header: 'Заявки',
        value: (row) => row.workOrderNumbers.join(', '),
      },
    ];
    exportToCsv('analytics-materials-' + exportSuffix(query), columnsCsv, rows);
  };

  const handlePng = () =>
    chartToPng(chartRef.current, 'analytics-materials-' + exportSuffix(query) + '.png');
  const handlePdf = () => printBlock(blockRef.current, 'Анализ материалов · ' + periodLabel);

  return (
    <div className="an-block" ref={blockRef}>
      <Card
        title="Анализ материалов"
        subtitle="Топ-10 материалов по стоимости расхода и структура затрат"
        actions={
          <div className="an-block__actions">
            <span className="an-count">{formatMoney(totalCost)}</span>
            <ExportMenu onPng={handlePng} onCsv={handleCsv} onPdf={handlePdf} />
          </div>
        }
      >
        {materialsQuery.error ? (
          <ErrorState message={materialsQuery.error} onRetry={materialsQuery.refresh} />
        ) : materialsQuery.loading && !materialsQuery.data ? (
          <BlockSkeleton rows={5} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Расхода материалов нет"
            description="За выбранный период списаний по материалам не было."
          />
        ) : (
          <div className="an-materials">
            <div className="an-chart an-chart--tall" ref={chartRef}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={top}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(value) => formatNumber(Number(value))}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={178}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11 }}
                    tickFormatter={(value) => shortLabel(String(value), 26)}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-3)' }}
                    content={
                      <ChartTooltip
                        labelFormatter={(label) => String(label)}
                        valueFormatter={(value) => formatMoney(value)}
                      />
                    }
                  />
                  <Bar dataKey="cost" name="Стоимость" fill={barColor} radius={[0, 4, 4, 0]} barSize={16} animationDuration={500}>
                    {top.map((row, index) => (
                      <Cell key={row.materialId} fill={index === 0 ? topColor : barColor} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="an-block__table-head">
              <div>
                <h4 className="an-block__table-title">Расход материалов</h4>
                <span className="an-block__table-subtitle">
                  Позиций: {formatNumber(rows.length)} · бюджет расхода {formatMoney(totalCost)}
                </span>
              </div>
            </div>

            <DataTable
              columns={columns}
              rows={rows}
              loading={materialsQuery.loading}
              rowKey={(row) => row.materialId}
              emptyText="Расхода материалов нет"
              initialPageSize={10}
              pageSizeOptions={[10, 25, 50]}
            />
          </div>
        )}
      </Card>

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? 'История списаний · ' + selected.name : 'История списаний'}
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setSelected(null)}>
            Закрыть
          </Button>
        }
      >
        {selected ? (
          <>
            <div className="an-modal-summary">
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Всего списано</span>
                <span className="an-modal-summary__value">
                  {formatNumber(selected.quantity, 2) + ' ' + selected.unit}
                </span>
              </div>
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Стоимость</span>
                <span className="an-modal-summary__value">{formatMoney(selected.cost)}</span>
              </div>
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Доля бюджета</span>
                <span className="an-modal-summary__value">
                  {formatNumber(selected.budgetPct, 1)}%
                </span>
              </div>
            </div>
            {selected.workOrderNumbers.length === 0 ? (
              <EmptyState
                title="Заявок нет"
                description="Материал не связан ни с одной заявкой за период."
              />
            ) : (
              <>
                <DataTable
                  columns={historyColumns}
                  rows={historyRows}
                  rowKey={(row) => row.number}
                  emptyText="История списаний пуста"
                  initialPageSize={10}
                  pageSizeOptions={[10]}
                  footer={
                    <span className="an-modal-total">
                      Итого: {formatNumber(selected.quantity, 2)} {selected.unit} ·{' '}
                      {formatMoney(selected.cost)}
                    </span>
                  }
                />
                <p className="an-modal-note">
                  API отдаёт суммарный расход по материалу, поэтому разбивка по заявкам
                  оценочная — равными долями.
                </p>
              </>
            )}
          </>
        ) : null}
      </Modal>
    </div>
  );
}
