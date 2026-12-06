import { useRef, useState } from 'react';
import {
  Button,
  Card,
  ErrorState,
  Field,
  IconDownload,
  IconFileText,
  IconPlus,
  Input,
  Select,
  useToast,
} from '../../components/ui';
import { http, USE_MOCK } from '../../api/client';
import type { QueryParams } from '../../api/client';
import { useAuth } from '../../store/auth';
import type {
  ApiResponse,
  DowntimeDynamicsPoint,
  DowntimeRow,
  ExportLink,
  MaintenanceType,
  MaterialUsageRow,
  Paginated,
  RequestsByStatusRow,
  ScheduleCompletionRow,
  SliceItem,
  WorkshopScheduleCompletion,
} from '../../types';
import { WORK_ORDER_STATUS_LABELS } from '../../types';
import { exportToCsv, printBlock } from '../../utils/export';
import type { ExportColumn } from '../../utils/export';
import { capDowntimeDynamics, normalizeSlices } from '../../utils/analytics';
import { MOCK_TODAY } from '../../utils/demoClock';
import { formatDate, formatDateTime } from '../../utils/format';
import { ExportLinkModal } from './components/ExportLinkModal';
import { ReportsBlankSheet } from './components/ReportsBlankSheet';
import { ReportsPreview } from './components/ReportsPreview';
import { ReportsSkeleton } from './components/ReportsSkeleton';
import { TemplatesStrip } from './components/TemplatesStrip';
import type {
  GeneratedReport,
  ReportParams,
  ReportType,
  SavedTemplate,
  WorkOrderRow,
} from './components/reportTypes';
import {
  DEFAULT_REPORT_PARAMS,
  isReportParams,
  REPORT_FILE_SLUGS,
  REPORT_TEMPLATES_KEY,
  REPORT_TYPE_LABELS,
  REPORT_WORKSHOP_OPTIONS,
  workshopLabel,
} from './components/reportTypes';
import './reports.css';

const REPORT_TYPE_OPTIONS = (Object.keys(REPORT_TYPE_LABELS) as ReportType[]).map((type) => ({
  value: type,
  label: REPORT_TYPE_LABELS[type],
}));

function loadTemplates(): SavedTemplate[] {
  try {
    const raw = localStorage.getItem(REPORT_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: SavedTemplate[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      if (typeof record.id !== 'string' || typeof record.name !== 'string') continue;
      const candidate: unknown = record.params;
      if (!isReportParams(candidate)) continue;
      result.push({
        id: record.id,
        name: record.name,
        params: {
          type: candidate.type,
          from: candidate.from,
          to: candidate.to,
          workshopId: candidate.workshopId,
        },
      });
    }
    return result;
  } catch {
    return [];
  }
}

function persistTemplates(templates: SavedTemplate[]): boolean {
  try {
    localStorage.setItem(REPORT_TEMPLATES_KEY, JSON.stringify(templates));
    return true;
  } catch {
    return false;
  }
}

function validateParams(params: ReportParams): string | null {
  if (!params.from || !params.to) return 'Укажите начало и окончание периода отчёта.';
  if (params.from > params.to) return 'Дата начала периода не может быть позже даты окончания.';
  return null;
}

function unwrap<T>(response: ApiResponse<T>, what: string): T {
  if (!response.success || response.data === null) {
    throw new Error(response.message || 'Не удалось загрузить ' + what + '.');
  }
  return response.data;
}

/** Реальный API ограничивает pageSize значением 200. */
const REPORT_ORDERS_PAGE_SIZE = 200;
/** Разумный предел предпросмотра; PDF на сервере формируется по всем данным. */
const REPORT_ORDERS_MAX_ROWS = 1000;

interface ReportOrdersResult {
  items: WorkOrderRow[];
  total: number;
}

async function fetchReportOrders(query: QueryParams): Promise<ReportOrdersResult> {
  const items: WorkOrderRow[] = [];
  const maxPages = Math.ceil(REPORT_ORDERS_MAX_ROWS / REPORT_ORDERS_PAGE_SIZE);
  let total = 0;

  for (let page = 1; page <= maxPages; page += 1) {
    const response = await http.get<Paginated<WorkOrderRow>>('/work-orders', {
      ...query,
      page,
      pageSize: REPORT_ORDERS_PAGE_SIZE,
    });
    const data = unwrap(response, 'реестр заявок');
    total = data.total;
    items.push(...data.items);
    if (data.items.length === 0 || items.length >= data.total) break;
  }

  return { items: items.slice(0, REPORT_ORDERS_MAX_ROWS), total };
}

async function buildReport(params: ReportParams, generatedBy?: string): Promise<GeneratedReport> {
  // В демо-режиме отчёт датируется «сегодня» mock-мира, как и PDF из mock-бэкенда.
  const generatedAt = (USE_MOCK ? MOCK_TODAY : new Date()).toISOString();
  const query = {
    from: params.from,
    to: params.to,
    workshopId: params.workshopId || undefined,
  };

  if (params.type === 'requests') {
    const [statusesResponse, typesResponse, prioritiesResponse, ordersPage] = await Promise.all([
      http.get<RequestsByStatusRow[]>('/analytics/requests-by-status', query),
      http.get<SliceItem[]>('/analytics/requests-slices', { ...query, group: 'type' }),
      http.get<SliceItem[]>('/analytics/requests-slices', { ...query, group: 'priority' }),
      fetchReportOrders(query),
    ]);

    const statuses = unwrap(statusesResponse, 'сводку по статусам');
    const typeSlices = normalizeSlices(unwrap(typesResponse, 'срез по типам'));
    const prioritySlices = normalizeSlices(unwrap(prioritiesResponse, 'срез по приоритетам'));

    const fromTime = new Date(params.from + 'T00:00:00').getTime();
    const toTime = new Date(params.to + 'T23:59:59.999').getTime();
    const orders = ordersPage.items
      .filter((order) => {
        const created = new Date(order.createdAt).getTime();
        return created >= fromTime && created <= toTime;
      })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

    return {
      type: 'requests',
      params,
      generatedAt,
      generatedBy,
      statuses,
      typeSlices,
      prioritySlices,
      orders,
      ordersTotal: ordersPage.total,
    };
  }

  if (params.type === 'downtime') {
    const response = await http.get<{ dynamics: DowntimeDynamicsPoint[]; top: DowntimeRow[] }>(
      '/analytics/downtime',
      query,
    );
    const data = unwrap(response, 'данные по простоям');
    return {
      type: 'downtime',
      params,
      generatedAt,
      generatedBy,
      dynamics: capDowntimeDynamics(data.dynamics),
      top: data.top,
    };
  }

  if (params.type === 'materials') {
    const response = await http.get<MaterialUsageRow[]>('/analytics/materials', query);
    const rows = unwrap(response, 'данные по материалам');
    return {
      type: 'materials',
      params,
      generatedAt,
      generatedBy,
      rows,
    };
  }

  const [completionResponse, typesResponse] = await Promise.all([
    http.get<{ rows: ScheduleCompletionRow[]; byWorkshop: WorkshopScheduleCompletion[] }>(
      '/analytics/schedule-completion',
      query,
    ),
    http.get<MaintenanceType[]>('/maintenance-types'),
  ]);
  const completion = unwrap(completionResponse, 'данные по графику ТО');
  const maintenanceTypes = unwrap(typesResponse, 'виды ТО');
  const typeNames: Record<string, string> = {};
  maintenanceTypes.forEach((type) => {
    typeNames[type.id] = type.name;
  });

  return {
    type: 'schedule',
    params,
    generatedAt,
    generatedBy,
    rows: completion.rows,
    byWorkshop: completion.byWorkshop,
    typeNames,
  };
}

export default function ReportsPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [params, setParams] = useState<ReportParams>({ ...DEFAULT_REPORT_PARAMS });
  const [templates, setTemplates] = useState<SavedTemplate[]>(loadTemplates);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'ready'>('idle');
  const [report, setReport] = useState<GeneratedReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paramError, setParamError] = useState<string | null>(null);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportLink, setExportLink] = useState<ExportLink | null>(null);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'xlsx'>('pdf');
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const previewRef = useRef<HTMLDivElement>(null);
  const requestSeq = useRef(0);

  const updateParam = <K extends keyof ReportParams>(key: K, value: ReportParams[K]) => {
    setParams((current) => ({ ...current, [key]: value }));
    setParamError(null);
  };

  const handleGenerate = async () => {
    const validation = validateParams(params);
    if (validation) {
      setParamError(validation);
      return;
    }

    requestSeq.current += 1;
    const sequence = requestSeq.current;
    setStatus('loading');
    setError(null);
    setReport(null);

    try {
      const nextReport = await buildReport(params, user?.fullName);
      if (requestSeq.current !== sequence) return;
      setReport(nextReport);
      setStatus('ready');
      toast.success('Отчёт сформирован.');
    } catch (err) {
      if (requestSeq.current !== sequence) return;
      const message = err instanceof Error ? err.message : 'Не удалось сформировать отчёт.';
      setError(message);
      setStatus('error');
      toast.error('Не удалось сформировать отчёт.');
    }
  };

  const handleSaveTemplate = () => {
    const fallbackName =
      REPORT_TYPE_LABELS[params.type] + ' · ' + formatDate(params.from) + ' — ' + formatDate(params.to);
    const entered = window.prompt('Название шаблона', fallbackName);
    if (!entered || !entered.trim()) return;

    const template: SavedTemplate = {
      id: 'tpl-' + Date.now(),
      name: entered.trim(),
      params: { ...params },
    };
    const next = [...templates, template];
    setTemplates(next);
    if (!persistTemplates(next)) {
      toast.error('Не удалось сохранить шаблон: локальное хранилище недоступно.');
      return;
    }
    toast.success('Шаблон «' + template.name + '» сохранён.');
  };

  const handleApplyTemplate = (template: SavedTemplate) => {
    setParams({ ...template.params });
    setParamError(null);
    toast.info('Шаблон «' + template.name + '» применён.');
  };

  const handleRemoveTemplate = (id: string) => {
    const next = templates.filter((template) => template.id !== id);
    setTemplates(next);
    if (!persistTemplates(next)) {
      toast.error('Не удалось обновить список шаблонов.');
      return;
    }
    toast.info('Шаблон удалён.');
  };

  const handlePrint = () => {
    if (!report) return;
    const title =
      'Отчёт «' +
      REPORT_TYPE_LABELS[report.type] +
      '» за период ' +
      formatDate(report.params.from) +
      ' — ' +
      formatDate(report.params.to);
    try {
      printBlock(previewRef.current, title);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Не удалось открыть печать.');
    }
  };

  const handleCsv = () => {
    if (!report) return;
    const filename =
      'otchet-' +
      REPORT_FILE_SLUGS[report.type] +
      '-' +
      report.params.from +
      '-' +
      report.params.to;

    if (report.type === 'requests') {
      const columns: ExportColumn<WorkOrderRow>[] = [
        { key: 'number', header: 'Номер заявки' },
        {
          key: 'equipment',
          header: 'Оборудование',
          value: (row) =>
            (row.equipmentName || row.equipmentId) +
            (row.equipmentModel ? ' ' + row.equipmentModel : ''),
        },
        {
          key: 'status',
          header: 'Статус',
          value: (row) => WORK_ORDER_STATUS_LABELS[row.status],
        },
        { key: 'createdAt', header: 'Создана', value: (row) => formatDate(row.createdAt) },
        { key: 'plannedEnd', header: 'Плановая дата', value: (row) => formatDate(row.plannedEnd) },
        { key: 'actualEnd', header: 'Факт завершения', value: (row) => formatDate(row.actualEnd) },
        {
          key: 'brigade',
          header: 'Бригада',
          value: (row) => row.brigadeCode || row.brigadeId || '',
        },
      ];
      exportToCsv<WorkOrderRow>(filename, columns, report.orders);
    } else if (report.type === 'downtime') {
      const columns: ExportColumn<DowntimeRow>[] = [
        { key: 'equipmentId', header: 'Оборудование' },
        {
          key: 'workshopId',
          header: 'Цех',
          value: (row) => workshopLabel(row.workshopId),
        },
        { key: 'hours', header: 'Часы простоя' },
        { key: 'pct', header: 'Доля, %' },
        { key: 'reason', header: 'Причина' },
      ];
      exportToCsv<DowntimeRow>(filename, columns, report.top);
    } else if (report.type === 'materials') {
      const columns: ExportColumn<MaterialUsageRow>[] = [
        { key: 'name', header: 'Материал' },
        { key: 'quantity', header: 'Количество' },
        { key: 'unit', header: 'Ед.' },
        { key: 'cost', header: 'Сумма, ₽' },
        {
          key: 'workOrderNumbers',
          header: 'Заявки',
          value: (row) => row.workOrderNumbers.join(', '),
        },
      ];
      exportToCsv<MaterialUsageRow>(filename, columns, report.rows);
    } else {
      const columns: ExportColumn<ScheduleCompletionRow>[] = [
        {
          key: 'maintenanceTypeId',
          header: 'Вид ТО',
          value: (row) => report.typeNames[row.maintenanceTypeId] || row.maintenanceTypeId,
        },
        { key: 'planned', header: 'План' },
        { key: 'done', header: 'Выполнено' },
        { key: 'pct', header: 'Выполнение, %' },
        { key: 'overdue', header: 'Просрочено' },
      ];
      exportToCsv<ScheduleCompletionRow>(filename, columns, report.rows);
    }

    toast.success('CSV-файл сформирован.');
  };

  const handleCreateLink = async (format: 'pdf' | 'xlsx' = exportFormat) => {
    if (!report) return;
    setExportFormat(format);
    setExportOpen(true);
    setExportLoading(true);
    setExportError(null);
    setExportLink(null);

    try {
      const response = await http.post<ExportLink>('/export/report', {
        type: report.params.type,
        from: report.params.from,
        to: report.params.to,
        workshopId: report.params.workshopId || undefined,
        format,
      });
      const link = unwrap(response, 'временную ссылку');
      setExportLink(link);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Не удалось сформировать ссылку на файл.');
    } finally {
      setExportLoading(false);
    }
  };

  const handleCloseExport = () => {
    setExportOpen(false);
    setExportLink(null);
    setExportError(null);
    setExportLoading(false);
  };

  return (
    <div className="page page-reports">
      <div className="page-head">
        <div className="page-title">
          <h1>Отчёты</h1>
          <span className="subtitle">
            Формирование и выгрузка отчётов по заявкам, простоям, материалам и графику ТО
          </span>
        </div>
      </div>

      <TemplatesStrip
        templates={templates}
        onApply={handleApplyTemplate}
        onRemove={handleRemoveTemplate}
      />

      <Card
        title="Параметры отчёта"
        subtitle="Выберите тип отчёта, период и цех"
        className="page-reports__params-card"
        actions={
          <Button
            variant="ghost"
            size="sm"
            icon={<IconPlus size={15} />}
            onClick={handleSaveTemplate}
          >
            Сохранить шаблон
          </Button>
        }
      >
        <div className="page-reports__params-grid">
          <Field label="Тип отчёта" htmlFor="report-type">
            <Select
              id="report-type"
              value={params.type}
              onChange={(value) => updateParam('type', value as ReportType)}
              options={REPORT_TYPE_OPTIONS}
            />
          </Field>
          <Field label="Период с" htmlFor="report-from" required>
            <Input
              id="report-from"
              type="date"
              value={params.from}
              max={params.to || undefined}
              onChange={(event) => updateParam('from', event.target.value)}
            />
          </Field>
          <Field label="Период по" htmlFor="report-to" required>
            <Input
              id="report-to"
              type="date"
              value={params.to}
              min={params.from || undefined}
              onChange={(event) => updateParam('to', event.target.value)}
            />
          </Field>
          <Field label="Цех" htmlFor="report-workshop">
            <Select
              id="report-workshop"
              value={params.workshopId}
              onChange={(value) => updateParam('workshopId', value)}
              options={REPORT_WORKSHOP_OPTIONS}
            />
          </Field>
          <div className="page-reports__params-action">
            <Button
              loading={status === 'loading'}
              onClick={handleGenerate}
              block
            >
              Сформировать
            </Button>
          </div>
        </div>
        {paramError ? (
          <div className="page-reports__params-error" role="alert">
            {paramError}
          </div>
        ) : null}
      </Card>

      <div className="page-reports__preview">
        {status === 'idle' ? <ReportsBlankSheet /> : null}

        {status === 'loading' ? (
          <Card className="page-reports__placeholder">
            <ReportsSkeleton />
          </Card>
        ) : null}

        {status === 'error' ? (
          <Card className="page-reports__placeholder">
            <ErrorState
              message={error || 'Не удалось сформировать отчёт.'}
              onRetry={handleGenerate}
            />
          </Card>
        ) : null}

        {status === 'ready' && report ? (
          <>
            <div className="page-reports__toolbar">
              <div className="page-reports__toolbar-meta">
                <span className="page-reports__toolbar-title">Предпросмотр отчёта</span>
                <span>Сформирован {formatDateTime(report.generatedAt)}</span>
              </div>
              <div className="page-reports__toolbar-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<IconFileText size={15} />}
                  onClick={handlePrint}
                >
                  PDF
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<IconDownload size={15} />}
                  onClick={handleCsv}
                >
                  CSV
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<IconDownload size={15} />}
                  onClick={() => void handleCreateLink('xlsx')}
                  loading={exportLoading && exportFormat === 'xlsx'}
                  disabled={exportLoading}
                >
                  Excel
                </Button>
                <Button
                  size="sm"
                  icon={<IconDownload size={15} />}
                  onClick={() => void handleCreateLink('pdf')}
                  loading={exportLoading && exportFormat === 'pdf'}
                  disabled={exportLoading}
                >
                  PDF-файл
                </Button>
              </div>
            </div>

            <div ref={previewRef}>
              <ReportsPreview report={report} />
            </div>
          </>
        ) : null}
      </div>

      <ExportLinkModal
        open={exportOpen}
        link={exportLink}
        loading={exportLoading}
        error={exportError}
        onClose={handleCloseExport}
        onRetry={() => void handleCreateLink()}
      />
    </div>
  );
}
