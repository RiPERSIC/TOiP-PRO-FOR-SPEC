import type { CSSProperties, ReactNode } from 'react';

export interface ReportColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  width?: string | number;
  align?: 'left' | 'center' | 'right';
}

interface ReportTableProps<T> {
  columns: ReportColumn<T>[];
  rows: T[];
  emptyText?: string;
  maxHeight?: number | string;
}

function widthStyle<T>(column: ReportColumn<T>): CSSProperties | undefined {
  if (column.width === undefined) return undefined;
  return { width: typeof column.width === 'number' ? column.width + 'px' : column.width };
}

/** Компактная таблица для печатного предпросмотра отчёта. */
export function ReportTable<T>({ columns, rows, emptyText = 'Нет данных за период', maxHeight }: ReportTableProps<T>) {
  return (
    <div
      className="page-reports__table-wrap"
      style={maxHeight === undefined ? undefined : { maxHeight }}
    >
      <table className="page-reports__table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                style={widthStyle(column)}
                className={column.align ? 'is-' + column.align : undefined}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="page-reports__table-empty" colSpan={Math.max(1, columns.length)}>
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr key={index}>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={column.align ? 'is-' + column.align : undefined}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
