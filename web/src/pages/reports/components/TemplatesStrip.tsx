import { IconBook, IconX } from '../../../components/ui';
import { formatDate } from '../../../utils/format';
import type { SavedTemplate } from './reportTypes';
import { REPORT_TYPE_LABELS } from './reportTypes';

interface TemplatesStripProps {
  templates: SavedTemplate[];
  onApply: (template: SavedTemplate) => void;
  onRemove: (id: string) => void;
}

/** Сохранённые шаблоны параметров отчёта (localStorage). */
export function TemplatesStrip({ templates, onApply, onRemove }: TemplatesStripProps) {
  if (templates.length === 0) return null;

  return (
    <div className="page-reports__templates" aria-label="Сохранённые шаблоны отчётов">
      <span className="page-reports__templates-label">
        <IconBook size={15} />
        Шаблоны:
      </span>
      <div className="page-reports__templates-list">
        {templates.map((template) => {
          const meta =
            REPORT_TYPE_LABELS[template.params.type] +
            ' · ' +
            formatDate(template.params.from) +
            ' — ' +
            formatDate(template.params.to);
          return (
            <span className="page-reports__template" key={template.id}>
              <button
                type="button"
                className="page-reports__template-main"
                onClick={() => onApply(template)}
                title={'Применить шаблон: ' + template.name + '. ' + meta}
              >
                <span className="page-reports__template-name">{template.name}</span>
                <span className="page-reports__template-meta">{meta}</span>
              </button>
              <button
                type="button"
                className="page-reports__template-remove"
                onClick={() => onRemove(template.id)}
                aria-label={'Удалить шаблон «' + template.name + '»'}
                title="Удалить шаблон"
              >
                <IconX size={13} />
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}
