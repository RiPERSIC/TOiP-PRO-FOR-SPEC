import { Link } from 'react-router-dom';
import { Badge, Card, EmptyState } from '../../../components/ui';
import { IconCheck, IconChevronRight } from '../../../components/ui/icons';
import type { Violation } from '../../../types';

const KIND_LABELS: Record<Violation['kind'], string> = {
  overdue_request: 'Просроченная заявка',
  expiring_request: 'Истекает срок',
  interval_exceeded: 'Межремонтный интервал',
  overdue_maintenance: 'Просроченное ТО',
};

export interface ViolationsCardProps {
  violations: Violation[];
}

/** Нарушения и просрочки с переходом в связанный объект. */
export function ViolationsCard({ violations }: ViolationsCardProps) {
  const criticalCount = violations.filter((violation) => violation.severity === 'critical').length;

  return (
    <Card
      title="Нарушения и просрочки"
      subtitle="Требуют внимания руководителя"
      actions={
        violations.length > 0 ? (
          <div className="dash-violations-badges">
            {criticalCount > 0 ? <Badge color="red">{criticalCount} критично</Badge> : null}
            <Badge color="amber">{violations.length} всего</Badge>
          </div>
        ) : null
      }
    >
      {violations.length === 0 ? (
        <EmptyState
          icon={<IconCheck size={28} />}
          title="Нарушений нет"
          description="Все заявки и график ТО выполняются в срок."
        />
      ) : (
        <ul className="dash-violations">
          {violations.map((violation) => (
            <li
              className={['dash-violation', 'dash-violation--' + violation.severity].join(' ')}
              key={violation.id}
            >
              <span className="dash-violation__marker" aria-hidden="true" />
              <div className="dash-violation__body">
                <div className="dash-violation__text">{violation.text}</div>
                <div className="dash-violation__meta">
                  <Badge color={violation.severity === 'critical' ? 'red' : 'amber'}>
                    {violation.severity === 'critical' ? 'Критично' : 'Предупреждение'}
                  </Badge>
                  <span className="dash-violation__kind">{KIND_LABELS[violation.kind]}</span>
                </div>
              </div>
              <Link className="dash-violation__link" to={violation.link}>
                Открыть
                <IconChevronRight size={14} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
