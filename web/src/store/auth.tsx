import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError, http } from '../api/client';
import { getStoredUser, getToken, setStoredUser, setTokens } from '../api/token';
import type { User, UserRole } from '../types';

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  hasRole: (roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredUser(): User | null {
  if (!getToken()) return null;
  const raw = getStoredUser();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(readStoredUser);

  // Если токен есть, а пользователя в localStorage нет — запрашиваем профиль.
  useEffect(() => {
    if (!getToken() || user) return;
    let alive = true;
    http
      .get<User>('/auth/me')
      .then((response) => {
        if (!alive || !response.data) return;
        setUser(response.data);
        setStoredUser(response.data);
      })
      .catch(() => {
        if (!alive) return;
        setTokens(null, null);
        setStoredUser(null);
      });
    return () => {
      alive = false;
    };
    // Проверка выполняется один раз при монтировании.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const response = await http.post<LoginResponse>('/auth/login', { email, password });
    const payload = response.data;
    if (!payload) {
      const status =
        response.error_code === 'UNAUTHORIZED'
          ? 401
          : response.error_code === 'FORBIDDEN'
            ? 403
            : response.error_code === 'TOO_MANY_REQUESTS'
              ? 429
              : 400;
      throw new ApiError(response.message || 'Не удалось выполнить вход.', status, response.error_code);
    }
    setTokens(payload.accessToken, payload.refreshToken);
    setStoredUser(payload.user);
    setUser(payload.user);
  }, []);

  const logout = useCallback(() => {
    void http.post('/auth/logout').catch(() => undefined);
    setTokens(null, null);
    setStoredUser(null);
    setUser(null);
  }, []);

  const hasRole = useCallback(
    (roles: UserRole[]) => {
      if (!user) return false;
      if (!roles || roles.length === 0) return true;
      return roles.includes(user.role);
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, isAuthenticated: user !== null, login, logout, hasRole }),
    [user, login, logout, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth должен использоваться внутри AuthProvider.');
  return context;
}
