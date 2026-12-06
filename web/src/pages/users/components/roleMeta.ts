import type { BadgeColor } from '../../../components/ui';
import type { UserRole } from '../../../types';

/** Цвет бейджа роли в таблице и модальном окне. */
export const ROLE_BADGE_COLORS: Record<UserRole, BadgeColor> = {
  admin: 'violet',
  manager: 'blue',
  engineer: 'info',
  master: 'amber',
  brigade_member: 'gray',
};
