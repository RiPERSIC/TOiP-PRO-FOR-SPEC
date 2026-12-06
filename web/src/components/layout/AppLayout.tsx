import { useEffect, useLayoutEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { prefetchRoute } from '../../hooks/prefetchRoutes';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { SIDEBAR_ITEMS } from '../../routes';
import { useAuth } from '../../store/auth';
import { ToastHost } from '../ui/Toast';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import './AppLayout.css';

const COLLAPSE_KEY = 'toir.sidebarCollapsed';

export function AppLayout() {
  const isMobile = useMediaQuery('(max-width: 900px)');
  const location = useLocation();
  const { user, hasRole } = useAuth();
  const [collapsed, setCollapsed] = useState<boolean>(
    () => localStorage.getItem(COLLAPSE_KEY) === '1',
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  // После первого экрана не спеша подгружаем остальные разделы в фоне.
  // Клик по меню тогда открывает данные из кэша, а не ждёт mock-задержку.
  useEffect(() => {
    if (!user) return;

    const paths = SIDEBAR_ITEMS
      .filter((item) => hasRole(item.roles))
      .map((item) => item.path);

    // «Аналитика» тяжелее остальных разделов, поэтому её данные грузим сразу:
    // к моменту клика они уже в кэше, даже если пользователь не наводил на меню.
    if (paths.includes('/analytics')) prefetchRoute('/analytics');

    const remaining = paths.filter((path) => path !== '/analytics');
    let cancelled = false;
    let index = 0;
    let timer = 0;

    const step = () => {
      if (cancelled || index >= remaining.length) return;
      prefetchRoute(remaining[index]);
      index += 1;
      timer = window.setTimeout(step, 140);
    };

    timer = window.setTimeout(step, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [user, hasRole]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Каждый раздел открывается с начала: без унаследованной прокрутки и скачков шапки.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    if (!isMobile) setMobileOpen(false);
  }, [isMobile]);

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  const sidebarCollapsed = !isMobile && collapsed;
  const sidebarMobileOpen = isMobile && mobileOpen;

  return (
    <div className={['layout-app', sidebarCollapsed ? 'layout-app--collapsed' : ''].filter(Boolean).join(' ')}>
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={sidebarMobileOpen}
        isMobile={isMobile}
        onToggle={() => setCollapsed((value) => !value)}
        onCloseMobile={() => setMobileOpen(false)}
      />
      {sidebarMobileOpen ? (
        <div
          className="layout-overlay"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}
      <div className="layout-main">
        <Topbar onMenuClick={() => setMobileOpen((value) => !value)} />
        <main className="layout-content">
          <Outlet />
        </main>
      </div>
      <ToastHost />
    </div>
  );
}

export default AppLayout;
