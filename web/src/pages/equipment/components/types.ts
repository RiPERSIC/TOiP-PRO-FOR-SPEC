import type {
  Equipment,
  EquipmentStatusEvent,
  MaintenanceScheduleEntry,
  WorkOrder,
  Workshop,
} from '../../../types';

/**
 * Ответ GET /equipment/:id.
 * Mock-бэкенд отдаёт history; контракт карточки допускает statusHistory.
 */
export interface EquipmentDetailPayload {
  equipment: Equipment;
  history?: EquipmentStatusEvent[];
  statusHistory?: EquipmentStatusEvent[];
  workOrders?: WorkOrder[];
  schedule?: MaintenanceScheduleEntry[];
  totalDowntimeHours?: number;
  workshop?: Workshop;
}
