import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable } from './DataTable';
import type { Column } from './DataTable';

interface Row {
  id: number;
  name: string;
  value: number;
}

const columns: Column<Row>[] = [
  { key: 'name', header: 'Название', render: (row) => row.name, sortValue: (row) => row.name },
  { key: 'value', header: 'Значение', render: (row) => row.value, sortValue: (row) => row.value },
];

const rows: Row[] = [
  { id: 1, name: 'gamma', value: 5 },
  { id: 2, name: 'alpha', value: 10 },
  { id: 3, name: 'beta', value: 2 },
];

const manyRows: Row[] = Array.from({ length: 60 }, (_, index) => ({
  id: index + 1,
  name: 'Строка ' + (index + 1),
  value: index + 1,
}));

function bodyRows(): string[][] {
  return screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent ?? ''));
}

describe('DataTable', () => {
  it('сортирует строки по клику на заголовок (строки и числа)', () => {
    render(<DataTable<Row> columns={columns} rows={rows} />);

    fireEvent.click(screen.getByRole('button', { name: /Название/ }));
    expect(bodyRows().map((cells) => cells[0])).toEqual(['alpha', 'beta', 'gamma']);

    fireEvent.click(screen.getByRole('button', { name: /Название/ }));
    expect(bodyRows().map((cells) => cells[0])).toEqual(['gamma', 'beta', 'alpha']);

    fireEvent.click(screen.getByRole('button', { name: /Значение/ }));
    expect(bodyRows().map((cells) => cells[1])).toEqual(['2', '5', '10']);

    fireEvent.click(screen.getByRole('button', { name: /Значение/ }));
    expect(bodyRows().map((cells) => cells[1])).toEqual(['10', '5', '2']);
  });

  it('переключает страницы и размер страницы 25/50/100', () => {
    render(<DataTable<Row> columns={columns} rows={manyRows} initialPageSize={25} />);

    expect(screen.getByText('Показано 1–25 из 60')).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(25);
    expect(bodyRows()[0][0]).toBe('Строка 1');

    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByText('Показано 26–50 из 60')).toBeInTheDocument();
    expect(bodyRows()[0][0]).toBe('Строка 26');

    fireEvent.change(screen.getByLabelText('Строк на странице'), { target: { value: '50' } });
    expect(screen.getByText('Показано 1–50 из 60')).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(50);
    expect(bodyRows()[0][0]).toBe('Строка 1');

    fireEvent.change(screen.getByLabelText('Строк на странице'), { target: { value: '100' } });
    expect(screen.getByText('Показано 1–60 из 60')).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(60);
  });

  it('поиск фильтрует строки и показывает EmptyState при отсутствии совпадений', () => {
    render(<DataTable<Row> columns={columns} rows={rows} searchable searchPlaceholder="Поиск по строкам" />);

    fireEvent.change(screen.getByLabelText('Поиск по таблице'), { target: { value: 'beta' } });
    expect(bodyRows()).toHaveLength(1);
    expect(bodyRows()[0][0]).toBe('beta');

    fireEvent.change(screen.getByLabelText('Поиск по таблице'), { target: { value: 'zzz' } });
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
    expect(screen.queryByText('alpha')).not.toBeInTheDocument();
  });

  it('пустые данные → EmptyState с текстом emptyText', () => {
    render(<DataTable<Row> columns={columns} rows={[]} emptyText="Оборудование не найдено" />);
    expect(screen.getByText('Оборудование не найдено')).toBeInTheDocument();
    expect(screen.getByText('Нет записей')).toBeInTheDocument();
  });
});
