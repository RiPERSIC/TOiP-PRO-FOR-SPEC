import { isValidElement, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { EmptyState } from './EmptyState';
import { Input } from './Input';
import { Select } from './Select';
import { Skeleton } from './Skeleton';
import { IconChevronDown, IconChevronLeft, IconChevronRight, IconSearch } from './icons';
import './DataTable.css';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  searchValue?: (row: T) => string;
  width?: string | number;
  align?: 'left' | 'center' | 'right';
  /** Дополнительный CSS-класс для th и td (например, скрытие колонки на узких экранах). */
  className?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  loading?: boolean;
  emptyText?: string;
  searchable?: boolean | ((row: T, query: string) => boolean);
  searchPlaceholder?: string;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  footer?: ReactNode;
  initialPageSize?: number;
  pageSizeOptions?: number[];
  rowKey?: (row: T) => string;
  /** Управляемая сортировка: если задана, массив rows уже отсортирован снаружи. */
  sortKey?: string | null;
  sortDir?: 'asc' | 'desc';
  onSortChange?: (key: string | null, dir: 'asc' | 'desc') => void;
}

function nodeToText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeToText).join(' ');
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode };
    return nodeToText(props.children);
  }
  return '';
}

function defaultRowKey<T>(row: T, index: number): string {
  const record = row as unknown as Record<string, unknown>;
  const id = record.id;
  return typeof id === 'string' || typeof id === 'number' ? String(id) : String(index);
}

function cellStyle<T>(column: Column<T>): CSSProperties | undefined {
  if (column.width === undefined) return undefined;
  return { width: typeof column.width === 'number' ? column.width + 'px' : column.width };
}

export function DataTable<T>({
  columns,
  rows,
  loading = false,
  emptyText = 'Нет данных',
  searchable = false,
  searchPlaceholder = 'Поиск…',
  onRowClick,
  rowClassName,
  footer,
  initialPageSize,
  pageSizeOptions,
  rowKey,
  sortKey: controlledSortKey,
  sortDir: controlledSortDir,
  onSortChange,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [pageSize, setPageSize] = useState<number>(
    () => initialPageSize ?? (pageSizeOptions && pageSizeOptions[0]) ?? 25,
  );
  const pageOptions = useMemo(() => {
    const base = pageSizeOptions && pageSizeOptions.length > 0 ? pageSizeOptions : [25, 50, 100];
    if (base.includes(pageSize)) return base;
    return [...base, pageSize].sort((left, right) => left - right);
  }, [pageSizeOptions, pageSize]);
  const [page, setPage] = useState(1);
  const [internalSortKey, setInternalSortKey] = useState<string | null>(null);
  const [internalSortDir, setInternalSortDir] = useState<'asc' | 'desc'>('asc');
  const isSortControlled = controlledSortKey !== undefined || onSortChange !== undefined;
  const sortKey = controlledSortKey !== undefined ? controlledSortKey : internalSortKey;
  const sortDir = controlledSortDir ?? internalSortDir;
  const setSortKey = isSortControlled ? () => undefined : setInternalSortKey;
  const setSortDir = isSortControlled ? () => undefined : setInternalSortDir;

  const searchFn = typeof searchable === 'function' ? searchable : null;

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return rows;
    if (searchFn) return rows.filter((row) => searchFn(row, normalized));
    if (!searchable) return rows;
    return rows.filter((row) =>
      columns.some((column) => {
        const value = column.searchValue ? column.searchValue(row) : nodeToText(column.render(row));
        return value.toLowerCase().includes(normalized);
      }),
    );
  }, [rows, query, columns, searchable, searchFn]);

  const sortColumn = sortKey ? columns.find((column) => column.key === sortKey) : undefined;

  const sorted = useMemo(() => {
    if (isSortControlled) return filtered;
    if (!sortColumn || !sortColumn.sortValue) return filtered;
    const getValue = sortColumn.sortValue;
    const direction = sortDir === 'asc' ? 1 : -1;
    return filtered.slice().sort((left, right) => {
      const a = getValue(left);
      const b = getValue(right);
      if (typeof a === 'number' && typeof b === 'number') return (a - b) * direction;
      return String(a).localeCompare(String(b), 'ru', { numeric: true }) * direction;
    });
  }, [filtered, sortColumn, sortDir, isSortControlled]);

  const total = sorted.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * pageSize;
  const pageRows = sorted.slice(start, start + pageSize);
  const end = Math.min(start + pageSize, total);
  const showPager = total > 0 && (pageCount > 1 || total > Math.min(...pageOptions));

  const pageNumbers = useMemo(() => {
    const result: number[] = [];
    const first = Math.max(1, Math.min(safePage - 2, pageCount - 4));
    const last = Math.min(pageCount, first + 4);
    for (let index = first; index <= last; index += 1) result.push(index);
    return result;
  }, [safePage, pageCount]);

  const toggleSort = (column: Column<T>) => {
    if (!column.sortValue) return;
    let nextKey: string | null = column.key;
    let nextDir: 'asc' | 'desc' = 'asc';
    if (sortKey === column.key) {
      if (sortDir === 'asc') {
        nextDir = 'desc';
      } else {
        nextKey = null;
        nextDir = 'asc';
      }
    }
    if (onSortChange) {
      onSortChange(nextKey, nextDir);
      return;
    }
    setSortKey(nextKey);
    setSortDir(nextDir);
  };

  const handlePageSize = (value: string) => {
    const next = Number(value);
    if (!Number.isFinite(next) || next <= 0) return;
    setPageSize(next);
    setPage(1);
  };

  return (
    <div className="ui-datatable">
      {searchable ? (
        <div className="ui-datatable__toolbar">
          <div className="ui-datatable__search">
            <span className="ui-datatable__search-icon" aria-hidden="true">
              <IconSearch size={16} />
            </span>
            <Input
              className="ui-datatable__search-input"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder={searchPlaceholder}
              aria-label="Поиск по таблице"
            />
          </div>
        </div>
      ) : null}

      <div className="ui-datatable__scroll" aria-busy={loading || undefined}>
        <table className="ui-datatable__table">
          <thead>
            <tr>
              {columns.map((column) => {
                const sortable = Boolean(column.sortValue);
                const active = sortKey === column.key;
                const ariaSort = !sortable
                  ? undefined
                  : active
                    ? sortDir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none';
                return (
                  <th
                    key={column.key}
                    scope="col"
                    style={cellStyle(column)}
                    aria-sort={ariaSort}
                    className={[
                      column.align ? 'ui-datatable__cell--' + column.align : '',
                      column.className ?? '',
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        className={['ui-datatable__sort', active ? 'is-active' : ''].filter(Boolean).join(' ')}
                        onClick={() => toggleSort(column)}
                      >
                        <span>{column.header}</span>
                        <span
                          className={[
                            'ui-datatable__sort-icon',
                            active ? 'is-active' : '',
                            active && sortDir === 'asc' ? 'is-asc' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          aria-hidden="true"
                        >
                          <IconChevronDown size={14} />
                        </span>
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 6 }).map((_, rowIndex) => (
                <tr key={'skeleton-' + rowIndex} className="ui-datatable__row">
                  {columns.map((column, columnIndex) => (
                    <td key={column.key} className="ui-datatable__cell">
                      <Skeleton h={14} w={columnIndex === 0 ? '55%' : '80%'} />
                    </td>
                  ))}
                </tr>
              ))
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={Math.max(1, columns.length)} className="ui-datatable__empty">
                  <EmptyState
                    title={query.trim() ? 'Ничего не найдено' : emptyText}
                    description={query.trim() ? 'Попробуйте изменить поисковый запрос.' : undefined}
                  />
                </td>
              </tr>
            ) : (
              pageRows.map((row, index) => {
                const classes = [
                  'ui-datatable__row',
                  onRowClick ? 'is-clickable' : '',
                  rowClassName ? rowClassName(row) : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <tr
                    key={rowKey ? rowKey(row) : defaultRowKey(row, start + index)}
                    className={classes}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                  >
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={[
                          'ui-datatable__cell',
                          column.align ? 'ui-datatable__cell--' + column.align : '',
                          column.className ?? '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {column.render(row)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="ui-datatable__bottom">
        <div className="ui-datatable__info">
          {total === 0 ? 'Нет записей' : 'Показано ' + (start + 1) + '–' + end + ' из ' + total}
        </div>
        {showPager ? (
          <div className="ui-datatable__pager">
            <label className="ui-datatable__page-size">
              <span>Строк:</span>
              <Select
                value={String(pageSize)}
                onChange={handlePageSize}
                options={pageOptions.map((option) => ({ value: String(option), label: String(option) }))}
                aria-label="Строк на странице"
              />
            </label>
            <button
              type="button"
              className="ui-datatable__page-btn"
              onClick={() => setPage(Math.max(1, safePage - 1))}
              disabled={safePage <= 1}
              aria-label="Предыдущая страница"
            >
              <IconChevronLeft size={16} />
            </button>
            {pageNumbers.map((number) => (
              <button
                key={number}
                type="button"
                className={['ui-datatable__page-btn', number === safePage ? 'is-active' : '']
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setPage(number)}
                aria-current={number === safePage ? 'page' : undefined}
              >
                {number}
              </button>
            ))}
            <button
              type="button"
              className="ui-datatable__page-btn"
              onClick={() => setPage(Math.min(pageCount, safePage + 1))}
              disabled={safePage >= pageCount}
              aria-label="Следующая страница"
            >
              <IconChevronRight size={16} />
            </button>
          </div>
        ) : null}
      </div>

      {footer !== undefined ? <div className="ui-datatable__footer">{footer}</div> : null}
    </div>
  );
}
