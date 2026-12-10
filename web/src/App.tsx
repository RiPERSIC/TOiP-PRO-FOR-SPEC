import { Component } from 'react';
import type { CSSProperties, ErrorInfo, ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { Button } from './components/ui/Button';
import { ToastProvider } from './components/ui/Toast';
import { IconAlert, IconRefresh } from './components/ui/icons';
import AnalyticsPage from './pages/analytics/AnalyticsPage';
import DashboardPage from './pages/dashboard/DashboardPage';
import EquipmentDetailPage from './pages/equipment/EquipmentDetailPage';
import EquipmentPage from './pages/equipment/EquipmentPage';
import LoginPage from './pages/login/LoginPage';
import ReferencesPage from './pages/references/ReferencesPage';
import ReportsPage from './pages/reports/ReportsPage';
import OneCPage from './pages/integrations/OneCPage';
import SchedulePage from './pages/schedule/SchedulePage';
import UsersPage from './pages/users/UsersPage';
import WorkOrderDetailPage from './pages/workorders/WorkOrderDetailPage';
import WorkOrdersPage from './pages/workorders/WorkOrdersPage';
import { ROUTES } from './routes';
import { AuthProvider, useAuth } from './store/auth';
import { ServerEventsProvider } from './store/serverEvents';
import type { UserRole } from './types';

const ANALYTICS_ROLES: UserRole[] = ['admin', 'manager', 'engineer'];
const ADMIN_ROLES: UserRole[] = ['admin'];

const errorPageStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: '100vh',
  padding: 'var(--sp-5)',
  background: 'var(--bg)',
};

const errorCardStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 'var(--sp-3)',
  width: '100%',
  maxWidth: '480px',
  padding: 'var(--sp-6)',
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-lg)',
  boxShadow: 'var(--shadow-3)',
  textAlign: 'center',
};

const errorIconStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '56px',
  height: '56px',
  borderRadius: '50%',
  background: 'var(--danger-soft)',
  color: 'var(--danger)',
};

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Неизвестная ошибка.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Ошибка приложения:', error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div style={errorPageStyle}>
        <div style={errorCardStyle}>
          <span style={errorIconStyle} aria-hidden="true">
            <IconAlert size={28} />
          </span>
          <h1 style={{ fontSize: 'var(--fs-xl)' }}>Что-то пошло не так</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>{this.state.message}</p>
          <Button icon={<IconRefresh size={16} />} onClick={() => window.location.reload()}>
            Перезагрузить
          </Button>
        </div>
      </div>
    );
  }
}

function ProtectedRoute({ roles, children }: { roles?: UserRole[]; children: ReactNode }) {
  const { isAuthenticated, hasRole } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to={ROUTES.login} replace state={{ from: location }} />;
  }
  if (roles && roles.length > 0 && !hasRole(roles)) {
    return <Navigate to={ROUTES.dashboard} replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path={ROUTES.login} element={<LoginPage />} />
      <Route
        path={ROUTES.dashboard}
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route
          path="analytics"
          element={
            <ProtectedRoute roles={ANALYTICS_ROLES}>
              <AnalyticsPage />
            </ProtectedRoute>
          }
        />
        <Route path="work-orders" element={<WorkOrdersPage />} />
        <Route path="work-orders/:id" element={<WorkOrderDetailPage />} />
        <Route path="equipment" element={<EquipmentPage />} />
        <Route path="equipment/:id" element={<EquipmentDetailPage />} />
        <Route path="schedule" element={<SchedulePage />} />
        <Route path="integrations/1c" element={<ProtectedRoute roles={['admin','engineer']}><OneCPage /></ProtectedRoute>} />
        <Route
          path="references"
          element={
            <ProtectedRoute roles={ANALYTICS_ROLES}>
              <ReferencesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports"
          element={
            <ProtectedRoute roles={ANALYTICS_ROLES}>
              <ReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="users"
          element={
            <ProtectedRoute roles={ADMIN_ROLES}>
              <UsersPage />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to={ROUTES.dashboard} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <ServerEventsProvider>
            <ToastProvider>
              <AppRoutes />
            </ToastProvider>
          </ServerEventsProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
