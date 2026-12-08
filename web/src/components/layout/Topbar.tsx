import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { http } from '../../api/client';
import { CONNECTION_STATUS_LABELS } from '../../api/serverEvents';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useDebounce } from '../../hooks/useDebounce';
import { ROUTES } from '../../routes';
import { useAuth } from '../../store/auth';
import { useServerEvents } from '../../store/serverEvents';
import { ROLE_LABELS } from '../../types';
import type { AppNotification, GlobalSearchResults } from '../../types';
import { formatRelative } from '../../utils/format';
import { Avatar } from '../ui/Avatar';
import { Spinner } from '../ui/Spinner';
import { useToast } from '../ui/Toast';
import {
  IconBell,
  IconChevronDown,
  IconLogout,
  IconMenu,
  IconSearch,
  IconSettings,
  IconUser,
  IconX,
} from '../ui/icons';
import { ProfileModal } from './ProfileModal';
import type { ProfileTab } from './ProfileModal';
import './Topbar.css';

export interface TopbarProps {
  onMenuClick: () => void;
}

export function Topbar({ onMenuClick }: TopbarProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const { user, logout, hasRole } = useAuth();
  const { status: connectionStatus, reconnect } = useServerEvents();
  const isAdmin = hasRole(['admin']);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileModal, setProfileModal] = useState<ProfileTab | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const debouncedQuery = useDebounce(searchQuery, 300).trim();
  const searchEnabled = debouncedQuery.length >= 2;

  const {
    data: searchResults,
    loading: searchLoading,
    error: searchError,
  } = useApiQuery<GlobalSearchResults>(searchEnabled ? '/search' : null, {
    query: { q: debouncedQuery },
  });

  const {
    data: notificationsData,
    loading: notificationsLoading,
    error: notificationsError,
    refresh: refreshNotifications,
  } = useApiQuery<AppNotification[]>('/notifications');

  const notifications = notificationsData ?? [];
  const unread = notifications.filter((notification) => !notification.isRead).length;

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchFocused(false);
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSearchFocused(false);
      setNotificationsOpen(false);
      setProfileOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const navigateTo = (path: string) => {
    setSearchFocused(false);
    setSearchQuery('');
    navigate(path);
  };

  const handleBellClick = () => {
    if (!notificationsOpen) refreshNotifications();
    setNotificationsOpen(!notificationsOpen);
    setProfileOpen(false);
    setSearchFocused(false);
  };

  const handleProfileClick = () => {
    setProfileOpen(!profileOpen);
    setNotificationsOpen(false);
    setSearchFocused(false);
  };

  const handleMarkAll = async () => {
    setMarkingAll(true);
    try {
      await http.post('/notifications/read-all');
      refreshNotifications();
    } catch {
      toast.error('Не удалось отметить уведомления прочитанными.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleNotificationClick = async (notification: AppNotification) => {
    try {
      if (!notification.isRead) {
        await http.post('/notifications/' + notification.id + '/read');
        refreshNotifications();
      }
      if (notification.link) {
        setNotificationsOpen(false);
        navigate(notification.link);
      }
    } catch {
      toast.error('Не удалось открыть уведомление.');
    }
  };

  const openProfileModal = (tab: ProfileTab) => {
    setProfileOpen(false);
    setProfileModal(tab);
  };

  const handleLogout = () => {
    setProfileOpen(false);
    logout();
    navigate(ROUTES.login, { replace: true });
  };

  const trimmedQuery = searchQuery.trim();
  const showSearchPanel = searchFocused && trimmedQuery.length > 0;
  const searchPending = trimmedQuery.length >= 2 && trimmedQuery !== debouncedQuery;
  const totalResults = searchResults
    ? searchResults.workOrders.length + searchResults.equipment.length + searchResults.users.length
    : 0;

  const connectionMeta = {
    label: CONNECTION_STATUS_LABELS[connectionStatus],
    hint:
      connectionStatus === 'online'
        ? 'Соединение с сервером активно: изменения приходят автоматически.'
        : connectionStatus === 'offline'
          ? 'Нет сети или сервер недоступен. Проверьте подключение — данные обновятся автоматически.'
          : 'Соединение с сервером потеряно. Идёт переподключение с нарастающей задержкой.',
  };

  return (
    <header className="layout-topbar">
      <button type="button" className="layout-topbar__menu" onClick={onMenuClick} aria-label="Открыть меню">
        <IconMenu size={20} />
      </button>

      <div className="layout-search" ref={searchRef}>
        <span className="layout-search__icon" aria-hidden="true">
          <IconSearch size={17} />
        </span>
        <input
          className="layout-search__input"
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          onFocus={() => setSearchFocused(true)}
          placeholder="Поиск: заявка, оборудование, сотрудник"
          aria-label="Глобальный поиск"
        />
        {searchQuery ? (
          <button
            type="button"
            className="layout-search__clear"
            onClick={() => setSearchQuery('')}
            aria-label="Очистить поиск"
          >
            <IconX size={14} />
          </button>
        ) : null}

        {showSearchPanel ? (
          <div className="layout-search__panel">
            {trimmedQuery.length < 2 ? (
              <div className="layout-search__state">Введите минимум 2 символа</div>
            ) : searchPending || searchLoading ? (
              <div className="layout-search__state">
                <Spinner size="sm" /> Поиск…
              </div>
            ) : searchError ? (
              <div className="layout-search__state">{searchError}</div>
            ) : !searchResults || totalResults === 0 ? (
              <div className="layout-search__state">Ничего не найдено</div>
            ) : (
              <>
                {searchResults.workOrders.length > 0 ? (
                  <div className="layout-search__group">
                    <div className="layout-search__group-title">Заявки</div>
                    {searchResults.workOrders.map((order) => (
                      <button
                        key={order.id}
                        type="button"
                        className="layout-search-item"
                        onClick={() =>
                          navigateTo(ROUTES.workOrders + '/' + encodeURIComponent(order.id))
                        }
                      >
                        <span className="layout-search-item__title">{order.number}</span>
                        <span className="layout-search-item__meta">{order.description}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {searchResults.equipment.length > 0 ? (
                  <div className="layout-search__group">
                    <div className="layout-search__group-title">Оборудование</div>
                    {searchResults.equipment.map((equipment) => (
                      <button
                        key={equipment.id}
                        type="button"
                        className="layout-search-item"
                        onClick={() =>
                          navigateTo(ROUTES.equipment + '/' + encodeURIComponent(equipment.id))
                        }
                      >
                        <span className="layout-search-item__title">
                          {equipment.inventoryNumber} · {equipment.name}
                        </span>
                        <span className="layout-search-item__meta">{equipment.model}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {isAdmin && searchResults.users.length > 0 ? (
                  <div className="layout-search__group">
                    <div className="layout-search__group-title">Сотрудники</div>
                    {searchResults.users.map((employee) => (
                      <button
                        key={employee.id}
                        type="button"
                        className="layout-search-item"
                        onClick={() =>
                          navigateTo(ROUTES.users + '?search=' + encodeURIComponent(employee.fullName))
                        }
                      >
                        <span className="layout-search-item__title">{employee.fullName}</span>
                        <span className="layout-search-item__meta">
                          {employee.position} · {ROLE_LABELS[employee.role]}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>

      <div className="layout-topbar__actions">
        <button
          type="button"
          className={'layout-conn layout-conn--' + connectionStatus}
          title={connectionMeta.hint}
          aria-label={connectionMeta.label + '. ' + connectionMeta.hint}
          onClick={() => {
            if (connectionStatus !== 'online') reconnect();
          }}
        >
          <span className="layout-conn__dot" aria-hidden="true" />
          <span className="layout-conn__label" aria-live="polite">
            {connectionMeta.label}
          </span>
        </button>

        <div className="layout-topbar__popover" ref={notificationsRef}>
          <button
            type="button"
            className="layout-topbar__icon-btn"
            onClick={handleBellClick}
            aria-label={unread > 0 ? 'Уведомления, непрочитанных: ' + unread : 'Уведомления'}
            aria-expanded={notificationsOpen}
          >
            <IconBell size={19} />
            {unread > 0 ? (
              <span className="layout-topbar__badge">{unread > 99 ? '99+' : unread}</span>
            ) : null}
          </button>

          {notificationsOpen ? (
            <div className="layout-notif-panel">
              <div className="layout-notif-panel__head">
                <span className="layout-notif-panel__title">Уведомления</span>
                <button
                  type="button"
                  className="layout-notif-panel__read-all"
                  onClick={handleMarkAll}
                  disabled={unread === 0 || markingAll}
                >
                  {markingAll ? 'Отмечаем…' : 'Прочитать все'}
                </button>
              </div>
              <div className="layout-notif-list">
                {notificationsLoading ? (
                  <div className="layout-notif-panel__state">
                    <Spinner size="sm" />
                  </div>
                ) : notificationsError ? (
                  <div className="layout-notif-panel__state">{notificationsError}</div>
                ) : notifications.length === 0 ? (
                  <div className="layout-notif-panel__state">Новых уведомлений нет</div>
                ) : (
                  notifications.map((notification) => (
                    <button
                      key={notification.id}
                      type="button"
                      className={[
                        'layout-notif',
                        'layout-notif--' + notification.severity,
                        notification.isRead ? 'is-read' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => handleNotificationClick(notification)}
                    >
                      <span className="layout-notif__dot" aria-hidden="true" />
                      <span className="layout-notif__body">
                        <span className="layout-notif__title">{notification.title}</span>
                        <span className="layout-notif__text">{notification.body}</span>
                        <span className="layout-notif__time">{formatRelative(notification.createdAt)}</span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>

        {user ? (
          <div className="layout-topbar__popover" ref={profileRef}>
            <button
              type="button"
              className="layout-profile"
              onClick={handleProfileClick}
              aria-label="Меню профиля"
              aria-expanded={profileOpen}
            >
              <Avatar name={user.fullName} size="sm" />
              <span className="layout-profile__text">
                <span className="layout-profile__name">{user.fullName}</span>
                <span className="layout-profile__role">{ROLE_LABELS[user.role]}</span>
              </span>
              <IconChevronDown size={14} className="layout-profile__chevron" />
            </button>

            {profileOpen ? (
              <div className="layout-profile__menu">
                <div className="layout-profile__info">
                  <Avatar name={user.fullName} size="md" />
                  <div className="layout-profile__info-text">
                    <div className="layout-profile__info-name">{user.fullName}</div>
                    <div className="layout-profile__info-role">{user.position}</div>
                  </div>
                </div>
                <div className="layout-profile__items">
                  <button
                    type="button"
                    className="layout-profile__item"
                    onClick={() => openProfileModal('profile')}
                  >
                    <IconUser size={17} />
                    Профиль
                  </button>
                  <button
                    type="button"
                    className="layout-profile__item"
                    onClick={() => openProfileModal('settings')}
                  >
                    <IconSettings size={17} />
                    Настройки
                  </button>
                </div>
                <button type="button" className="layout-profile__logout" onClick={handleLogout}>
                  <IconLogout size={17} />
                  Выход
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <ProfileModal
        open={profileModal !== null}
        tab={profileModal ?? 'profile'}
        onTabChange={setProfileModal}
        onClose={() => setProfileModal(null)}
      />
    </header>
  );
}
