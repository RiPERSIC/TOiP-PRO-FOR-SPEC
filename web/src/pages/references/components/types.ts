import type { Brigade, User } from '../../../types';

/** Значения формы материала, общие для модала и локального демо-хранилища. */
export interface MaterialFormValues {
  name: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  price: number;
  storagePlace: string;
  supplier?: string;
}

/** Значения формы вида ТО. */
export interface MaintenanceTypeFormValues {
  code: string;
  name: string;
  description: string;
  periodicityDays: number;
  durationHours: number;
  requiresStop: boolean;
}

/** Бригада вместе с обогащением из GET /brigades. */
export interface BrigadeListItem extends Brigade {
  workshopName: string;
  activeOrders: number;
  loadPct?: number;
  members?: User[];
}
