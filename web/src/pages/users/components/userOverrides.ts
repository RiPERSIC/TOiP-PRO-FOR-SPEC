import type { User, UserRole } from '../../../types';

export interface BrigadeInfo {
  id: string;
  code: string;
  workshopId?: string;
  workshopName: string;
}

export interface ToggleTarget {
  user: User;
  nextActive: boolean;
}

export interface UserFilters {
  search: string;
  role: UserRole | '';
}
