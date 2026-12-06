import { Link, NavLink, useLocation } from 'react-router-dom';
import { prefetchRoute } from '../../hooks/prefetchRoutes';
import { SIDEBAR_ITEMS } from '../../routes';
import { useAuth } from '../../store/auth';
import { IconChevronLeft, IconChevronRight, IconWrench, IconX } from '../ui/icons';
import './Sidebar.css';

export interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  isMobile: boolean;
  onToggle: () => void;
  onCloseMobile: () => void;
}

export function Sidebar({ collapsed, mobileOpen, isMobile, onToggle, onCloseMobile }: SidebarProps) {
  const { hasRole } = useAuth();
  const { pathname } = useLocation();
  const items = SIDEBAR_ITEMS.filter((item) => hasRole(item.roles));

  const prefetch = (path: string) => {
    if (path !== pathname) prefetchRoute(path);
  };

  const classes = [
    'layout-sidebar',
    collapsed ? 'is-collapsed' : '',
    mobileOpen ? 'is-mobile-open' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside className={classes} aria-label="Основная навигация">
      <div className="layout-sidebar__brand">
        <Link
          to="/"
          className="layout-sidebar__brand-link"
          aria-label="ТОиР-Проф — на главную"
          title="На главную"
        >
          <span className="layout-sidebar__logo" aria-hidden="true">
            <IconWrench size={20} />
          </span>
          {!collapsed ? (
            <span className="layout-sidebar__brand-text">
              <strong>ТОиР-Проф</strong>
              <small>АО «ПМЗ»</small>
            </span>
          ) : null}
        </Link>
        {isMobile ? (
          <button
            type="button"
            className="layout-sidebar__close"
            onClick={onCloseMobile}
            aria-label="Закрыть меню"
          >
            <IconX size={18} />
          </button>
        ) : null}
      </div>

      <nav className="layout-sidebar__nav">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              title={collapsed ? item.label : undefined}
              onMouseEnter={() => prefetch(item.path)}
              onFocus={() => prefetch(item.path)}
              className={({ isActive }) =>
                ['layout-nav-item', isActive ? 'is-active' : ''].filter(Boolean).join(' ')
              }
            >
              <span className="layout-nav-item__icon" aria-hidden="true">
                <Icon size={20} />
              </span>
              {!collapsed ? <span className="layout-nav-item__label">{item.label}</span> : null}
            </NavLink>
          );
        })}
      </nav>

      {!isMobile ? (
        <button
          type="button"
          className="layout-sidebar__collapse"
          onClick={onToggle}
          aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
          title={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
        >
          {collapsed ? <IconChevronRight size={18} /> : <IconChevronLeft size={18} />}
        </button>
      ) : null}
    </aside>
  );
}
