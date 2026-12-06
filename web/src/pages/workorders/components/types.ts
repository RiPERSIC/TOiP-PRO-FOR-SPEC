import type {
  Brigade,
  Equipment,
  MaterialWriteOff,
  User,
  WorkOrder,
  WorkOrderStatus,
  WorkOrderStatusEvent,
} from '../../../types';

/** Активные статусы заявки (ещё не завершена и не отменена). */
export const ACTIVE_WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  'created',
  'assigned',
  'in_progress',
  'awaiting_parts',
];

export function isWorkOrderActive(status: WorkOrderStatus): boolean {
  return ACTIVE_WORK_ORDER_STATUSES.includes(status);
}

/** Строка реестра заявок: ответ mock-API дополнен названием оборудования и бригадой. */
export interface WorkOrderListItem extends WorkOrder {
  equipmentName: string;
  equipmentModel: string;
  brigadeCode?: string;
  createdByName?: string;
  isOverdue?: boolean;
}

/** Позиция списания материала с названием и единицей измерения. */
export interface WorkOrderMaterial extends MaterialWriteOff {
  materialName: string;
  unit: string;
}

/** Ответ GET /work-orders/:id. */
export interface WorkOrderDetailPayload {
  workOrder: WorkOrder & { isOverdue?: boolean };
  timeline: WorkOrderStatusEvent[];
  materials: WorkOrderMaterial[];
  equipment: Equipment | null;
  brigade: Brigade | null;
  createdBy: User | null;
}

/** Бригада с расчётной загруженностью (ответ GET /brigades). */
export interface BrigadeWithLoad extends Brigade {
  workshopName: string;
  activeOrders: number;
  loadPct?: number;
  members?: User[];
}
