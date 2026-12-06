import { Select } from '../../../components/ui';
import { IconChevronLeft, IconChevronRight } from '../../../components/ui';
import './ServerPager.css';

export interface ServerPagerProps {
  page: number;
  pageSize: number;
  total: number;
  loading?: boolean;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

const DEFAULT_PAGE_SIZES = [25, 50, 100];

/** Пагинатор для списков с серверной постраничной выдачей. */
export function ServerPager({
  page,
  pageSize,
  total,
  loading = false,
  pageSizeOptions = DEFAULT_PAGE_SIZES,
  onPageChange,
  onPageSizeChange,
}: ServerPagerProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, total);

  const numbers: number[] = [];
  const first = Math.max(1, Math.min(safePage - 2, pageCount - 4));
  const last = Math.min(pageCount, first + 4);
  for (let index = first; index <= last; index += 1) numbers.push(index);

  return (
    <div className="server-pager">
      <div className="server-pager__info">
        {loading
          ? 'Загрузка…'
          : total === 0
            ? 'Нет записей'
            : 'Показано ' + start + '–' + end + ' из ' + total}
      </div>
      <div className="server-pager__controls">
        <label className="server-pager__size">
          <span>Строк:</span>
          <Select
            value={String(pageSize)}
            onChange={(value) => onPageSizeChange(Number(value))}
            options={pageSizeOptions.map((option) => ({ value: String(option), label: String(option) }))}
            aria-label="Строк на странице"
          />
        </label>
        {total > 0 ? (
          <>
            <button
              type="button"
              className="server-pager__btn"
              onClick={() => onPageChange(safePage - 1)}
              disabled={loading || safePage <= 1}
              aria-label="Предыдущая страница"
            >
              <IconChevronLeft size={16} />
            </button>
            {numbers.map((number) => (
              <button
                key={number}
                type="button"
                className={['server-pager__btn', number === safePage ? 'is-active' : '']
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => onPageChange(number)}
                disabled={loading}
                aria-current={number === safePage ? 'page' : undefined}
              >
                {number}
              </button>
            ))}
            <button
              type="button"
              className="server-pager__btn"
              onClick={() => onPageChange(safePage + 1)}
              disabled={loading || safePage >= pageCount}
              aria-label="Следующая страница"
            >
              <IconChevronRight size={16} />
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
