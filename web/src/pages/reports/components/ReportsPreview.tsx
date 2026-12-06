import { IconWrench } from '../../../components/ui';
import { formatDate, formatDateTime } from '../../../utils/format';
import { DowntimeReport } from './DowntimeReport';
import { MaterialReport } from './MaterialReport';
import { RequestReport } from './RequestReport';
import { ScheduleReport } from './ScheduleReport';
import type { GeneratedReport } from './reportTypes';
import { REPORT_DOC_TITLES, workshopLabel } from './reportTypes';

interface ReportsPreviewProps {
  report: GeneratedReport;
}

/** Предпросмотр сформированного отчёта с печатной шапкой. */
export function ReportsPreview({ report }: ReportsPreviewProps) {
  const { params } = report;

  return (
    <div className="page-reports__sheet">
      <header className="page-reports__doc-head">
        <div className="page-reports__doc-brand">
          <span className="page-reports__doc-logo" aria-hidden="true">
            <IconWrench size={24} />
          </span>
          <span className="page-reports__doc-brand-text">
            <strong>ТОиР-Проф</strong>
            <span>АО «ПМЗ» · управление техническим обслуживанием и ремонтами</span>
          </span>
        </div>
        <div className="page-reports__doc-meta">
          <span className="page-reports__doc-eyebrow">Аналитический отчёт</span>
          <h2 className="page-reports__doc-title">{REPORT_DOC_TITLES[report.type]}</h2>
          <dl className="page-reports__doc-info">
            <div>
              <dt>Период</dt>
              <dd>
                {formatDate(params.from)} — {formatDate(params.to)}
              </dd>
            </div>
            <div>
              <dt>Цех</dt>
              <dd>{workshopLabel(params.workshopId)}</dd>
            </div>
            <div>
              <dt>Дата формирования</dt>
              <dd>{formatDateTime(report.generatedAt)}</dd>
            </div>
            {report.generatedBy ? (
              <div>
                <dt>Сформировал</dt>
                <dd>{report.generatedBy}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      </header>

      <div className="page-reports__sheet-body">
        {report.type === 'requests' ? <RequestReport report={report} /> : null}
        {report.type === 'downtime' ? <DowntimeReport report={report} /> : null}
        {report.type === 'materials' ? <MaterialReport report={report} /> : null}
        {report.type === 'schedule' ? <ScheduleReport report={report} /> : null}
      </div>

      <footer className="page-reports__doc-foot">
        <span>Документ сформирован автоматически в системе «ТОиР-Проф» · АО «ПМЗ»</span>
        <span>{formatDateTime(report.generatedAt)}</span>
      </footer>
    </div>
  );
}
