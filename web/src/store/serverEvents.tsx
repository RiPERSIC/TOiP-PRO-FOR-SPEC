import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { API_BASE, USE_MOCK } from '../api/client';
import {
  ServerEventStream,
  notifyServerChanged,
} from '../api/serverEvents';
import type { ServerEventsStatus } from '../api/serverEvents';
import { getToken } from '../api/token';
import { useAuth } from './auth';

interface ServerEventsContextValue {
  status: ServerEventsStatus;
  reconnect: () => void;
}

const ServerEventsContext = createContext<ServerEventsContextValue>({
  status: USE_MOCK ? 'online' : 'reconnecting',
  reconnect: () => undefined,
});

/**
 * Одно SSE-соединение на всё приложение. Монтируется под AuthProvider:
 * вход открывает поток, выход и размонтирование закрывают его.
 */
export function ServerEventsProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [status, setStatus] = useState<ServerEventsStatus>(
    USE_MOCK ? 'online' : 'reconnecting',
  );
  const streamRef = useRef<ServerEventStream | null>(null);

  useEffect(() => {
    // В unit-тестах и mock-режиме реального SSE-сервера нет.
    if (USE_MOCK) {
      setStatus('online');
      return;
    }
    if (!isAuthenticated) {
      setStatus('reconnecting');
      return;
    }

    const stream = new ServerEventStream({
      url: API_BASE + '/events',
      getToken,
      onStatus: setStatus,
      onChanged: notifyServerChanged,
      online: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
    });
    streamRef.current = stream;

    const handleOnline = () => stream.setOnline(true);
    const handleOffline = () => stream.setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    stream.start();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      stream.stop();
      if (streamRef.current === stream) streamRef.current = null;
    };
  }, [isAuthenticated]);

  const value = useMemo<ServerEventsContextValue>(
    () => ({
      status,
      reconnect: () => streamRef.current?.reconnect(),
    }),
    [status],
  );

  return (
    <ServerEventsContext.Provider value={value}>{children}</ServerEventsContext.Provider>
  );
}

export function useServerEvents(): ServerEventsContextValue {
  return useContext(ServerEventsContext);
}
