import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError, http } from '../../api/client';
import { describeApiError } from '../../api/errors';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  KpiCard,
  Select,
  Skeleton,
  useToast,
} from '../../components/ui';
import type { Column } from '../../components/ui';
import { IconCheck, IconPencil, IconRefresh, IconX } from '../../components/ui/icons';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useAuth } from '../../store/auth';
import { ROLE_LABELS } from '../../types';
import type { User, UserRole } from '../../types';
import { formatNumber } from '../../utils/format';
import { RoleChangeModal } from './components/RoleChangeModal';
import { ROLE_BADGE_COLORS } from './components/roleMeta';
import type { BrigadeInfo, ToggleTarget } from './components/userOverrides';
import './users.css';

const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as UserRole[]).map((value) => ({
  value,
  label: ROLE_LABELS[value],
}));

function workshopShortName(name: string): string {
  return name.split('·')[0].trim();
}

/** Экран «Пользователи»: доступен только администратору. */
export default function UsersPage() {
  const { user, hasRole } = useAuth();
  const toast = useToast();
  const isAdmin = hasRole(['admin']);

  const usersQuery = useApiQuery<User[]>(isAdmin ? '/users' : null);
  const brigadesQuery = useApiQuery<BrigadeInfo[]>(isAdmin ? '/brigades' : null);

  const [searchParams] = useSearchParams();
  const urlSearch = searchParams.get('search') ?? '';
  const [search, setSearch] = useState(() => urlSearch);
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [toggleTarget, setToggleTarget] = useState<ToggleTarget | null>(null);
  const [toggling, setToggling] = useState(false);
  const [roleUser, setRoleUser] = useState<User | null>(null);

  useEffect(() => {
    if (urlSearch) setSearch(urlSearch);
  }, [urlSearch]);

  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);

  const totalUsers = users.length;
  const activeUsers = users.filter((item) => item.isActive).length;
  const blockedUsers = totalUsers - activeUsers;

  const visibleUsers = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return users.filter((item) => {
      if (roleFilter && item.role !== roleFilter) return false;
      if (!normalized) return true;
      const haystack =
        item.fullName +
        ' ' +
        item.email +
        ' ' +
        (item.phone ?? '') +
        ' ' +
        item.position +
        ' ' +
        ROLE_LABELS[item.role];
      return haystack.toLowerCase().includes(normalized);
    });
  }, [users, search, roleFilter]);

  const brigadeMap = useMemo(() => {
    const map = new Map<string, BrigadeInfo>();
    for (const brigade of brigadesQuery.data ?? []) map.set(brigade.id, brigade);
    return map;
  }, [brigadesQuery.data]);

  const workshopMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const brigade of brigadesQuery.data ?? []) {
      if (brigade.workshopId && brigade.workshopName) {
        map.set(brigade.workshopId, brigade.workshopName);
      }
    }
    return map;
  }, [brigadesQuery.data]);

  const resetFilters = () => {
    setSearch('');
    setRoleFilter('');
  };

  const handleToggle = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      const response = await http.put<User>(
        '/users/' + encodeURIComponent(toggleTarget.user.id),
        { isActive: toggleTarget.nextActive },
      );
      if (!response.success) {
        throw new ApiError(response.message || 'Не удалось изменить статус.', 400, response.error_code);
      }
      toast.success(
        response.message ||
          (toggleTarget.nextActive ? 'Пользователь активирован.' : 'Пользователь заблокирован.'),
      );
      setToggleTarget(null);
      usersQuery.refresh();
    } catch (caught) {
      toast.error(describeApiError(caught, 'Не удалось изменить статус.'));
    } finally {
      setToggling(false);
    }
  };

  const handleRoleSaved = () => {
    usersQuery.refresh();
  };

  const columns: Column<User>[] = [
    {
      key: 'fullName',
      header: 'ФИО',
      sortValue: (row) => row.fullName,
      render: (row) => (
        <div className="users-person">
          <Avatar name={row.fullName} size="md" />
          <div className="users-person__text">
            <span className="users-person__name">
              {row.fullName}
              {row.id === user?.id ? <span className="users-self">это вы</span> : null}
            </span>
            <span className="users-person__position" title={row.position}>
              {row.position}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Email',
      sortValue: (row) => row.email,
      render: (row) => (
        <span className="users-email" title={row.email}>
          {row.email}
        </span>
      ),
    },
    {
      key: 'phone',
      header: 'Телефон',
      width: 140,
      className: 'users-col--phone',
      render: (row) =>
        row.phone ? (
          <span className="users-phone">{row.phone}</span>
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      key: 'role',
      header: 'Роль',
      width: 180,
      sortValue: (row) => ROLE_LABELS[row.role],
      render: (row) => {
        const brigade = row.brigadeId ? brigadeMap.get(row.brigadeId) : undefined;
        const workshopId = row.workshopId ?? brigade?.workshopId;
        const workshopName = workshopId ? workshopMap.get(workshopId) : undefined;
        const assignment = brigade
          ? brigade.code + (workshopName ? ' · ' + workshopShortName(workshopName) : '')
          : workshopName
            ? workshopShortName(workshopName)
            : null;

        return (
          <div className="users-role">
            <Badge color={ROLE_BADGE_COLORS[row.role]}>{ROLE_LABELS[row.role]}</Badge>
            {assignment ? (
              <span className="users-role__assignment" title={workshopName}>
                {assignment}
              </span>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'isActive',
      header: 'Статус',
      width: 118,
      sortValue: (row) => (row.isActive ? 1 : 0),
      render: (row) =>
        row.isActive ? <Badge color="green">Активен</Badge> : <Badge color="red">Заблокирован</Badge>,
    },
    {
      key: 'actions',
      header: 'Действия',
      width: 76,
      align: 'right',
      render: (row) => {
        const isSelf = row.id === user?.id;
        return (
          <div className="users-actions">
            <Button
              variant="ghost"
              size="sm"
              className="users-icon-btn"
              aria-label="Изменить роль"
              title="Изменить роль"
              icon={<IconPencil size={16} />}
              onClick={() => setRoleUser(row)}
            />
            {row.isActive ? (
              <Button
                variant="ghost"
                size="sm"
                className="users-icon-btn users-action-danger"
                disabled={isSelf}
                aria-label="Заблокировать"
                title={isSelf ? 'Нельзя заблокировать собственную учётную запись' : 'Заблокировать'}
                icon={<IconX size={16} />}
                onClick={() => setToggleTarget({ user: row, nextActive: false })}
              />
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="users-icon-btn"
                aria-label="Активировать"
                title="Активировать"
                icon={<IconCheck size={16} />}
                onClick={() => setToggleTarget({ user: row, nextActive: true })}
              />
            )}
          </div>
        );
      },
    },
  ];

  if (!isAdmin) {
    return (
      <div className="page page-users">
        <div className="page-head">
          <div className="page-title">
            <h1>Пользователи</h1>
            <span className="subtitle">Учётные записи, роли и доступ к системе</span>
          </div>
        </div>
        <Card>
          <EmptyState
            title="Нет доступа"
            description="Раздел «Пользователи» доступен только администратору системы."
          />
        </Card>
      </div>
    );
  }

  const initialLoading = usersQuery.loading && !usersQuery.data;
  const emptyText =
    users.length === 0
      ? 'Пользователи не найдены'
      : search.trim() || roleFilter
        ? 'По выбранным условиям пользователи не найдены'
        : 'Нет пользователей';

  return (
    <div className="page page-users">
      <div className="page-head">
        <div className="page-title">
          <h1>Пользователи</h1>
          <span className="subtitle">Учётные записи, роли и доступ к системе</span>
        </div>
        <Button
          variant="secondary"
          icon={<IconRefresh size={15} />}
          loading={usersQuery.loading}
          onClick={usersQuery.refresh}
        >
          Обновить
        </Button>
      </div>

      {!(usersQuery.error && !usersQuery.data) ? (
        <div className="users-kpis">
          <KpiCard
            title="Всего пользователей"
            value={initialLoading ? <Skeleton w={48} h={28} /> : formatNumber(totalUsers)}
            subtitle={initialLoading ? '\u00A0' : 'учётных записей в системе'}
          />
          <KpiCard
            title="Активных"
            value={initialLoading ? <Skeleton w={48} h={28} /> : formatNumber(activeUsers)}
            subtitle={
              initialLoading
                ? '\u00A0'
                : totalUsers > 0
                  ? formatNumber(Math.round((activeUsers / totalUsers) * 100)) + '% от всех'
                  : 'нет учётных записей'
            }
            tone="success"
          />
          <KpiCard
            title="Заблокированных"
            value={initialLoading ? <Skeleton w={48} h={28} /> : formatNumber(blockedUsers)}
            subtitle={
              initialLoading
                ? '\u00A0'
                : blockedUsers > 0
                  ? 'доступ к системе ограничен'
                  : 'все учётные записи активны'
            }
            tone={blockedUsers > 0 ? 'danger' : 'default'}
          />
        </div>
      ) : null}

      <Card className="users-filters-card">
        <div className="users-filters">
          <Field label="Поиск" htmlFor="users-search" className="users-filters__search">
            <Input
              id="users-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ФИО, email, телефон или должность"
            />
          </Field>
          <Field label="Роль" htmlFor="users-role">
            <Select
              id="users-role"
              value={roleFilter}
              onChange={(value) => setRoleFilter(value === '' ? '' : (value as UserRole))}
              options={ROLE_OPTIONS}
              placeholder="Все роли"
            />
          </Field>
          <div className="users-filters__actions">
            <Button
              variant="secondary"
              icon={<IconRefresh size={15} />}
              onClick={resetFilters}
              disabled={!search && !roleFilter}
            >
              Сбросить
            </Button>
          </div>
        </div>
      </Card>

      {usersQuery.error ? (
        <ErrorState message={usersQuery.error} onRetry={usersQuery.refresh} />
      ) : (
        <DataTable<User>
          columns={columns}
          rows={visibleUsers}
          loading={usersQuery.loading}
          emptyText={emptyText}
          rowKey={(row) => row.id}
          rowClassName={(row) => {
            const classes = [];
            if (!row.isActive) classes.push('users-row--inactive');
            if (row.id === user?.id) classes.push('users-row--self');
            return classes.join(' ');
          }}
        />
      )}

      <ConfirmDialog
        open={toggleTarget !== null}
        title={toggleTarget?.nextActive ? 'Активировать пользователя?' : 'Заблокировать пользователя?'}
        message={
          toggleTarget ? (
            <>
              Пользователь <strong>{toggleTarget.user.fullName}</strong>{' '}
              {toggleTarget.nextActive
                ? 'получит доступ к системе с текущей ролью.'
                : 'не сможет войти в систему до повторной активации.'}
            </>
          ) : (
            ''
          )
        }
        confirmText={toggleTarget?.nextActive ? 'Активировать' : 'Заблокировать'}
        danger={!toggleTarget?.nextActive}
        loading={toggling}
        onConfirm={() => void handleToggle()}
        onCancel={() => setToggleTarget(null)}
      />

      <RoleChangeModal
        open={roleUser !== null}
        user={roleUser}
        self={roleUser !== null && roleUser.id === user?.id}
        onClose={() => setRoleUser(null)}
        onSaved={handleRoleSaved}
      />
    </div>
  );
}
