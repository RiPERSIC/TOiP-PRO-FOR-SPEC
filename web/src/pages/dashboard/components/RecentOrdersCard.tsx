import { Link } from 'react-router-dom';
import { Card, DataTable, PriorityBadge, StatusBadge } from '../../../components/ui';
import type { Column } from '../../../components/ui';
import { IconChevronRight } from '../../../components/ui/icons';
import type { Equipment, WorkOrder } from '../../../types';
import { formatDate } from '../../../utils/format';
import { workshopShortName } from './constants';

export interface RecentOrdersCardProps {
  rows: WorkOrder[];
  equipment: Map<string, Equipment>;
  brigades: Map<string, string>;
  onRowClick: (row: WorkOrder) => void;
}

/** Таблица последних заявок с переходом в карточку. */
export function RecentOrdersCard({ rows, equipment, brigades, onRowClick }: RecentOrdersCardProps) {
  const columns: Column<WorkOrder>[] = [
    {
      key: 'number',
      header: '№ заявки',
      width: 124,
      render: (row) => <span className="mono dash-order-number">{row.number}</span>,
      sortValue: (row) => row.number,
    },
    {
      key: 'equipment',
      header: 'Оборудование',
      render: (row) => {
        const item = equipment.get(row.equipmentId);
        return (
          <div className="dash-table-name">
            <span>{item?.name ?? row.equipmentId}</span>
            <span className="dash-table-sub">
              {item ? item.model + ' · ' + item.inventoryNumber : row.equipmentId}
            </span>
          </div>
        );
      },
      searchValue: (row) => {
        const item = equipment.get(row.equipmentId);
        return item ? item.name + ' ' + item.model + ' ' + item.inventoryNumber : row.equipmentId;
      },
    },
    {
      key: 'workshop',
      header: 'Цех',
      width: 92,
      render: (row) => workshopShortName(row.workshopId),
    },
    {
      key: 'status',
      header: 'Статус',
      width: 130,
      render: (row) => <StatusBadge status={row.status} kind="work_order" />,
    },
    {
      key: 'priority',
      header: 'Приоритет',
      width: 118,
      render: (row) => <PriorityBadge priority={row.priority} />,
    },
    {
      key: 'brigade',
      header: 'Бригада',
      width: 110,
      render: (row) => brigades.get(row.brigadeId ?? '') ?? '—',
    },
    {
      key: 'createdAt',
      header: 'Дата создания',
      width: 118,
      align: 'right',
      render: (row) => formatDate(row.createdAt),
      sortValue: (row) => row.createdAt,
    },
  ];

  return (
    <Card
      className="dash-table-card"
      title="Последние заявки"
      subtitle="Оперативная сводка по последним обращениям"
      actions={
        <Link className="dash-link" to="/work-orders">
          Все заявки
          <IconChevronRight size={14} />
        </Link>
      }
      padded={false}
    >
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        onRowClick={onRowClick}
        initialPageSize={10}
        pageSizeOptions={[10]}
        emptyText="Заявок пока нет"
        rowClassName={(row) => (row.status === 'canceled' ? 'dash-row-muted' : '')}
      />
    </Card>
  );
}
