import type { UserRole } from './types';
import type { IconComponent } from './components/ui/icons';
import {
  IconBook,
  IconCalendar,
  IconChart,
  IconClipboard,
  IconCpu,
  IconDashboard,
  IconFileText,
  IconUsers,
} from './components/ui/icons';

export const ROUTES = {
  login: '/login',
  dashboard: '/',
  analytics: '/analytics',
  workOrders: '/work-orders',
  equipment: '/equipment',
  schedule: '/schedule',
  references: '/references',
  reports: '/reports',
  users: '/users',
  onec: '/integrations/1c',
} as const;

export type RouteKey = keyof typeof ROUTES;

export const ALL_ROLES: UserRole[] = ['admin', 'manager', 'engineer', 'master', 'brigade_member'];

export type SidebarItemId =
  | 'dashboard'
  | 'analytics'
  | 'workOrders'
  | 'equipment'
  | 'schedule'
  | 'references'
  | 'reports'
  | 'users'
  | 'onec';

export interface SidebarItem {
  id: SidebarItemId;
  label: string;
  path: string;
  icon: IconComponent;
  roles: UserRole[];
}

export const SIDEBAR_ITEMS: SidebarItem[] = [
  {id:'onec', label:'Интеграция с 1С', path:ROUTES.onec, icon:IconBook, roles:['admin','engineer']},
  { id: 'dashboard', label: 'Дашборд', path: ROUTES.dashboard, icon: IconDashboard, roles: ALL_ROLES },
  {
    id: 'analytics',
    label: 'Аналитика',
    path: ROUTES.analytics,
    icon: IconChart,
    roles: ['admin', 'manager', 'engineer'],
  },
  { id: 'workOrders', label: 'Заявки', path: ROUTES.workOrders, icon: IconClipboard, roles: ALL_ROLES },
  { id: 'equipment', label: 'Оборудование', path: ROUTES.equipment, icon: IconCpu, roles: ALL_ROLES },
  { id: 'schedule', label: 'График ТО', path: ROUTES.schedule, icon: IconCalendar, roles: ALL_ROLES },
  {
    id: 'references',
    label: 'Справочники',
    path: ROUTES.references,
    icon: IconBook,
    roles: ['admin', 'manager', 'engineer'],
  },
  {
    id: 'reports',
    label: 'Отчёты',
    path: ROUTES.reports,
    icon: IconFileText,
    roles: ['admin', 'manager', 'engineer'],
  },
  { id: 'users', label: 'Пользователи', path: ROUTES.users, icon: IconUsers, roles: ['admin'] },
];
