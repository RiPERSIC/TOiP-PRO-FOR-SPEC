import { useState } from 'react';
import { Card, EmptyState, Tabs } from '../../components/ui';
import { IconBook } from '../../components/ui/icons';
import { useAuth } from '../../store/auth';
import { BrigadesTab } from './components/BrigadesTab';
import { MaintenanceTypesTab } from './components/MaintenanceTypesTab';
import { MaterialsTab } from './components/MaterialsTab';
import './references.css';

type ReferencesTabId = 'types' | 'materials' | 'brigades';

const TABS = [
  { id: 'types', label: 'Виды ТО' },
  { id: 'materials', label: 'Материалы' },
  { id: 'brigades', label: 'Бригады' },
];

/** Экран «Справочники»: виды ТО, материалы и бригады. */
export default function ReferencesPage() {
  const { hasRole } = useAuth();
  const [active, setActive] = useState<ReferencesTabId>('types');

  const canView = hasRole(['admin', 'manager', 'engineer']);
  const canEdit = hasRole(['admin', 'engineer']);

  if (!canView) {
    return (
      <div className="page page-references">
        <div className="page-head">
          <div className="page-title">
            <h1>Справочники</h1>
            <span className="subtitle">Нормативы ТО, материалы и ремонтные бригады</span>
          </div>
        </div>
        <Card>
          <EmptyState
            title="Нет доступа"
            description="Раздел «Справочники» доступен администраторам, руководителям и инженерам по ТОиР."
            icon={<IconBook size={28} />}
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="page page-references">
      <div className="page-head">
        <div className="page-title">
          <h1>Справочники</h1>
          <span className="subtitle">
            Нормативы технического обслуживания, номенклатура материалов и бригады
          </span>
        </div>
      </div>

      <div className="ref-tabs">
        <Tabs tabs={TABS} active={active} onChange={(id) => setActive(id as ReferencesTabId)} />
      </div>

      {active === 'types' ? <MaintenanceTypesTab canEdit={canEdit} /> : null}
      {active === 'materials' ? <MaterialsTab canEdit={canEdit} /> : null}
      {active === 'brigades' ? <BrigadesTab /> : null}
    </div>
  );
}
