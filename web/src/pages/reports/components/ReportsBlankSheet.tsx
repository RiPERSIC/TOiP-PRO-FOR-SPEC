import { IconWrench } from '../../../components/ui';

const SHEET_SECTIONS = [
  { code: '1', title: 'Шапка', text: 'период, цех, автор' },
  { code: '2', title: 'Показатели', text: 'ключевые цифры за период' },
  { code: '3', title: 'Разрезы', text: 'статусы, типы, приоритеты' },
  { code: '4', title: 'Реестр', text: 'таблицы и графики' },
];

/** Пустой бланк отчёта: показывает структуру будущего документа до формирования. */
export function ReportsBlankSheet() {
  return (
    <div className="page-reports__sheet page-reports__sheet--blank">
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
          <span className="page-reports__doc-eyebrow">Форма Р-01 · предпросмотр</span>
          <h2 className="page-reports__doc-title">Отчёт не сформирован</h2>
          <dl className="page-reports__doc-info">
            <div>
              <dt>Период</dt>
              <dd>—</dd>
            </div>
            <div>
              <dt>Цех</dt>
              <dd>—</dd>
            </div>
            <div>
              <dt>Дата формирования</dt>
              <dd>—</dd>
            </div>
          </dl>
        </div>
      </header>

      <div className="page-reports__blank-body">
        <div className="page-reports__blank-prompt">
          <span className="reg-mark page-reports__blank-mark" aria-hidden="true" />
          <h3>Выберите параметры и нажмите «Сформировать»</h3>
          <p>Здесь появится предпросмотр отчёта с шапкой, таблицами и графиками.</p>
        </div>

        <ol className="page-reports__blank-sections">
          {SHEET_SECTIONS.map((section) => (
            <li key={section.code}>
              <span className="page-reports__blank-code">{section.code}</span>
              <strong>{section.title}</strong>
              <span>{section.text}</span>
            </li>
          ))}
        </ol>
      </div>

      <footer className="page-reports__doc-foot">
        <span>Бланк отчёта · ТОиР-Проф · АО «ПМЗ»</span>
        <span>Лист 1 из 1 · А4</span>
      </footer>
    </div>
  );
}
