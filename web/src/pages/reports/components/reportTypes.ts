import { MOCK_TODAY, TODAY_DAY } from '../../../utils/demoClock';
import type {
  DowntimeDynamicsPoint,
  DowntimeRow,
  MaterialUsageRow,
  RequestsByStatusRow,
  ScheduleCompletionRow,
  SliceItem,
  WorkOrder,
  WorkshopScheduleCompletion,
} from '../../../types';

export type ReportType = 'requests' | 'downtime' | 'materials' | 'schedule';

export interface ReportParams {
  type: ReportType;
  from: string;
  to: string;
  workshopId: string;
}

export interface SavedTemplate {
  id: string;
  name: string;
  params: ReportParams;
}

/** Строка реестра заявок: mock API обогащает заявку названием оборудования и бригадой. */
export interface WorkOrderRow extends WorkOrder {
  equipmentName?: string;
  equipmentModel?: string;
  brigadeCode?: string;
  createdByName?: string;
  isOverdue?: boolean;
}

interface ReportMeta {
  params: ReportParams;
  generatedAt: string;
  generatedBy?: string;
}

export interface RequestsReport extends ReportMeta {
  type: 'requests';
  statuses: RequestsByStatusRow[];
  typeSlices: SliceItem[];
  prioritySlices: SliceItem[];
  orders: WorkOrderRow[];
  /** Всего заявок по данным сервера (orders может быть ограничен предпросмотром). */
  ordersTotal?: number;
}

export interface DowntimeReport extends ReportMeta {
  type: 'downtime';
  dynamics: DowntimeDynamicsPoint[];
  top: DowntimeRow[];
}

export interface MaterialsReport extends ReportMeta {
  type: 'materials';
  rows: MaterialUsageRow[];
}

export interface ScheduleReport extends ReportMeta {
  type: 'schedule';
  rows: ScheduleCompletionRow[];
  byWorkshop: WorkshopScheduleCompletion[];
  typeNames: Record<string, string>;
}

export type GeneratedReport = RequestsReport | DowntimeReport | MaterialsReport | ScheduleReport;

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  requests: 'Заявки',
  downtime: 'Простои',
  materials: 'Материалы',
  schedule: 'Выполнение графика ТО',
};

export const REPORT_DOC_TITLES: Record<ReportType, string> = {
  requests: 'Отчёт по заявкам на ремонт и ТО',
  downtime: 'Простои оборудования',
  materials: 'Расход материалов',
  schedule: 'Выполнение графика технического обслуживания',
};

export const REPORT_FILE_SLUGS: Record<ReportType, string> = {
  requests: 'zayavki',
  downtime: 'prostoi',
  materials: 'materialy',
  schedule: 'grafik-to',
};

export const REPORT_TEMPLATES_KEY = 'toir.reportTemplates';

function reportStartDay(): string {
  const date = new Date(MOCK_TODAY);
  date.setDate(date.getDate() - 35);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

export const DEFAULT_REPORT_PARAMS: ReportParams = {
  type: 'requests',
  from: reportStartDay(),
  to: TODAY_DAY,
  workshopId: '',
};

export const REPORT_WORKSHOPS = [
  { id: 'WS-1', label: 'Цех №1 · Механосборочный' },
  { id: 'WS-2', label: 'Цех №2 · Сварочно-термический' },
  { id: 'WS-3', label: 'Цех №3 · Электротехнический' },
];

export const REPORT_WORKSHOP_OPTIONS = [
  { value: '', label: 'Все цеха' },
  ...REPORT_WORKSHOPS.map((workshop) => ({
    value: workshop.id,
    label: workshop.label + ' (' + workshop.id + ')',
  })),
];

export function workshopLabel(workshopId: string): string {
  if (!workshopId) return 'Все цеха';
  const found = REPORT_WORKSHOPS.find((workshop) => workshop.id === workshopId);
  return found ? found.label : workshopId;
}

export function workshopShortName(workshopId: string): string {
  const found = REPORT_WORKSHOPS.find((workshop) => workshop.id === workshopId);
  return found ? found.label.split(' · ')[0] : workshopId || '—';
}

export function isReportType(value: unknown): value is ReportType {
  return value === 'requests' || value === 'downtime' || value === 'materials' || value === 'schedule';
}

export function isReportParams(value: unknown): value is ReportParams {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    isReportType(record.type) &&
    typeof record.from === 'string' &&
    typeof record.to === 'string' &&
    typeof record.workshopId === 'string'
  );
}
