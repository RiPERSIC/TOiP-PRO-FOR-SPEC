import { Badge, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui';
import { IconBuilding, IconUsers } from '../../../components/ui/icons';
import { useApiQuery } from '../../../hooks/useApiQuery';
import { formatNumber } from '../../../utils/format';
import type { BrigadeListItem } from './types';

function brigadeLoad(brigade: BrigadeListItem): number {
  const value = brigade.loadPct ?? Math.round((brigade.activeOrders / 5) * 100);
  return Math.max(0, Math.min(100, Math.round(value)));
}

function loadTone(load: number): 'low' | 'mid' | 'high' {
  if (load >= 85) return 'high';
  if (load >= 60) return 'mid';
  return 'low';
}

function BrigadesSkeleton() {
  return (
    <div className="ref-brigades" aria-busy="true">
      {Array.from({ length: 3 }).map((_, index) => (
        <div className="ref-brigade-skeleton" key={index}>
          <div className="ref-brigade-skeleton__head">
            <Skeleton w="55%" h={18} />
            <Skeleton w={72} h={20} radius="999px" />
          </div>
          <Skeleton w="70%" h={12} />
          <Skeleton w="90%" h={12} />
          <Skeleton h={54} />
          <div className="ref-brigade-skeleton__row">
            <Skeleton w="45%" h={30} />
            <Skeleton w="45%" h={30} />
          </div>
          <Skeleton h={8} />
        </div>
      ))}
    </div>
  );
}

/** Вкладка «Бригады»: карточки с составом, активными заявками и загрузкой. */
export function BrigadesTab() {
  const { data, loading, error, refresh } = useApiQuery<BrigadeListItem[]>('/brigades');

  const brigades = data ?? [];
  const activeCount = brigades.filter((brigade) => brigade.isActive).length;

  return (
    <div className="ref-tab">
      <div className="ref-tab-head">
        <div>
          <h2 className="ref-tab-title">Ремонтные бригады</h2>
          <p className="ref-tab-subtitle">
            {loading && !data
              ? 'Загрузка бригад…'
              : formatNumber(brigades.length) +
                ' бригад · активных ' +
                formatNumber(activeCount) +
                ' · состав и текущая загрузка'}
          </p>
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : loading && !data ? (
        <BrigadesSkeleton />
      ) : brigades.length === 0 ? (
        <EmptyState
          title="Бригады не найдены"
          description="В справочнике пока нет ни одной ремонтной бригады."
          icon={<IconUsers size={28} />}
        />
      ) : (
        <div className="ref-brigades">
          {brigades.map((brigade) => {
            const load = brigadeLoad(brigade);
            const tone = loadTone(load);
            const members = brigade.members ?? [];
            return (
              <Card
                key={brigade.id}
                className="ref-brigade"
                title={brigade.code}
                subtitle={brigade.specialization}
                actions={
                  brigade.isActive ? (
                    <Badge color="green">Активна</Badge>
                  ) : (
                    <Badge color="gray">Неактивна</Badge>
                  )
                }
              >
                <div className="ref-brigade__body">
                  <div className="ref-brigade__workshop">
                    <IconBuilding size={15} />
                    <span>{brigade.workshopName || 'Цех не указан'}</span>
                  </div>

                  <div className="ref-brigade__members">
                    <div className="ref-brigade__label">
                      <IconUsers size={15} />
                      <span>Участники</span>
                      <span className="ref-brigade__count">{formatNumber(members.length)}</span>
                    </div>
                    {members.length > 0 ? (
                      <ul className="ref-brigade__member-list">
                        {members.map((member) => (
                          <li className="ref-brigade__member" key={member.id}>
                            <span className="ref-brigade__member-dot" aria-hidden="true" />
                            <span className="ref-brigade__member-name">{member.fullName}</span>
                            <span className="ref-brigade__member-role">{member.position}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="ref-brigade__empty">Участники не назначены</p>
                    )}
                  </div>

                  <div className="ref-brigade__stats">
                    <div className="ref-brigade__stat">
                      <span className="ref-brigade__stat-label">Активные заявки</span>
                      <strong className="ref-brigade__stat-value">{formatNumber(brigade.activeOrders)}</strong>
                    </div>
                    <div className="ref-brigade__stat">
                      <span className="ref-brigade__stat-label">Загруженность</span>
                      <strong className={'ref-brigade__stat-value ref-brigade__stat-value--' + tone}>
                        {formatNumber(load)}%
                      </strong>
                    </div>
                  </div>

                  <div
                    className={'ref-load ref-load--' + tone}
                    role="progressbar"
                    aria-label={'Загруженность ' + brigade.code}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={load}
                  >
                    <span className="ref-load__fill" style={{ width: load + '%' }} />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
