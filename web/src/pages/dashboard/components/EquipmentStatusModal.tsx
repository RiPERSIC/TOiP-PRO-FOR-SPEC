import { useNavigate } from 'react-router-dom';
import {
  Button,
  EmptyState,
  ErrorState,
  Modal,
  Skeleton,
} from '../../../components/ui';
import { IconCpu } from '../../../components/ui/icons';
import { useApiQuery } from '../../../hooks/useApiQuery';
import { EQUIPMENT_STATUS_LABELS } from '../../../types';
import type { Equipment, EquipmentStatus, Paginated } from '../../../types';
import { workshopShortName } from './constants';

export interface EquipmentStatusModalProps {
  status: EquipmentStatus | null;
  onClose: () => void;
}

/** Drill-down по сектору статуса: список оборудования с переходом в карточку. */
export function EquipmentStatusModal({ status, onClose }: EquipmentStatusModalProps) {
  const navigate = useNavigate();
  const { data, loading, error, refresh } = useApiQuery<Paginated<Equipment>>(
    status ? '/equipment' : null,
    { query: { status: status ?? '', pageSize: 100 } },
  );

  const items = data?.items ?? [];
  const title = status ? 'Оборудование: ' + EQUIPMENT_STATUS_LABELS[status] : 'Оборудование';

  const openCard = (equipmentId: string) => {
    onClose();
    navigate('/equipment/' + equipmentId);
  };

  return (
    <Modal
      open={status !== null}
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Закрыть
        </Button>
      }
    >
      {loading ? (
        <div className="dash-eq-list" aria-busy="true">
          {Array.from({ length: 5 }).map((_, index) => (
            <div className="dash-eq-row" key={index}>
              <Skeleton w={34} h={34} radius="var(--radius-sm)" />
              <div className="dash-eq-row__main">
                <Skeleton w="55%" h={16} />
                <Skeleton w="78%" h={12} />
              </div>
              <Skeleton w={132} h={30} />
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Оборудование не найдено"
          description="В выбранном статусе нет ни одной единицы оборудования."
        />
      ) : (
        <>
          <div className="dash-eq-summary">
            Найдено единиц: <strong>{items.length}</strong>
          </div>
          <div className="dash-eq-list">
            {items.map((equipment) => (
              <div className="dash-eq-row" key={equipment.id}>
                <span className="dash-eq-row__icon" aria-hidden="true">
                  <IconCpu size={18} />
                </span>
                <div className="dash-eq-row__main">
                  <div className="dash-eq-row__name">
                    {equipment.name} <span className="mono">{equipment.model}</span>
                  </div>
                  <div className="dash-eq-row__meta">
                    {equipment.inventoryNumber} · {workshopShortName(equipment.workshopId)}
                    {equipment.location ? ' · ' + equipment.location : ''}
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={() => openCard(equipment.id)}>
                  Открыть карточку
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
