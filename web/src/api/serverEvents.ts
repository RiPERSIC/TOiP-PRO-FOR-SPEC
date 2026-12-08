import { parseRetryAfter, refreshSession } from './client';

export type ConnectionStatus = 'connecting' | 'online' | 'reconnecting' | 'offline';
/** Историческое имя статуса, используемое провайдером приложения. */
export type ServerEventsStatus = ConnectionStatus;

export const CONNECTION_STATUS_LABELS: Record<ConnectionStatus, string> = {
  connecting: 'Переподключение…',
  online: 'Онлайн',
  reconnecting: 'Переподключение…',
  offline: 'Нет соединения',
};

export interface SseEvent {
  event: string;
  data: string;
  id?: string;
  retry?: number;
}

/**
 * Инкрементальный парсер text/event-stream.
 *
 * Понимает CRLF/LF/CR, многострочные data, комментарии-heartbeat (`:`),
 * поля id/retry и произвольные имена событий. Буфер можно кормить кусками
 * любой длины: недописанная строка остаётся до следующего вызова.
 */
export class SseParser {
  private buffer = '';
  private dataLines: string[] = [];
  private eventName = '';
  private lastEventId: string | undefined;
  private retryMs: number | undefined;
  private started = false;

  push(chunk: string): SseEvent[] {
    if (!chunk) return [];

    let text = chunk;
    if (!this.started) {
      this.started = true;
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    }

    this.buffer += text;
    const events: SseEvent[] = [];
    let lineStart = 0;
    let index = 0;

    while (index < this.buffer.length) {
      const char = this.buffer[index];
      if (char === '\n') {
        this.consumeLine(this.buffer.slice(lineStart, index), events);
        lineStart = index + 1;
      } else if (char === '\r') {
        // CRLF может прийти двумя чанками — ждём следующий символ.
        if (index + 1 >= this.buffer.length) break;
        this.consumeLine(this.buffer.slice(lineStart, index), events);
        if (this.buffer[index + 1] === '\n') index += 1;
        lineStart = index + 1;
      }
      index += 1;
    }

    this.buffer = this.buffer.slice(lineStart);
    return events;
  }

  reset(): void {
    this.buffer = '';
    this.dataLines = [];
    this.eventName = '';
    this.lastEventId = undefined;
    this.retryMs = undefined;
    this.started = false;
  }

  /** Завершает поток: отдаёт недописанное событие без пустой строки в конце. */
  flush(): SseEvent[] {
    const events: SseEvent[] = [];
    if (this.buffer) {
      const remaining = this.buffer;
      this.buffer = '';
      for (const line of remaining.split(/\r\n|\r|\n/)) {
        this.consumeLine(line, events);
      }
    }
    this.dispatch(events);
    this.eventName = '';
    return events;
  }

  private consumeLine(line: string, events: SseEvent[]): void {
    if (line === '') {
      this.dispatch(events);
      return;
    }
    if (line.startsWith(':')) return;

    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    switch (field) {
      case 'event':
        this.eventName = value;
        break;
      case 'data':
        this.dataLines.push(value);
        break;
      case 'id':
        if (!value.includes('\0')) this.lastEventId = value;
        break;
      case 'retry':
        if (/^\d+$/.test(value)) this.retryMs = Number(value);
        break;
      default:
        break;
    }
  }

  private dispatch(events: SseEvent[]): void {
    if (this.dataLines.length > 0) {
      events.push({
        event: this.eventName || 'message',
        data: this.dataLines.join('\n'),
        id: this.lastEventId,
        retry: this.retryMs,
      });
    }
    this.eventName = '';
    this.dataLines = [];
  }
}

/** Удобно для тестов и для разового разбора готового ответа. */
export function parseSseText(text: string): SseEvent[] {
  return new SseParser().push(text);
}

export function createSseParser(): SseParser {
  return new SseParser();
}

export interface ServerChange {
  type: string;
  id?: string;
  status?: string;
  timestamp?: string;
  data?: Record<string, unknown>;
}

/** Разбирает data события `changed`; мусор и heartbeat молча игнорируются. */
export function parseServerChange(raw: string): ServerChange | null {
  if (!raw.trim()) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const rawType =
    (typeof record.type === 'string' && record.type) ||
    (typeof record.entity === 'string' && record.entity) ||
    (typeof record.entityType === 'string' && record.entityType) ||
    '';
  if (!rawType.trim()) return null;

  const change: ServerChange = { type: rawType };
  if (typeof record.id === 'string') change.id = record.id;
  if (typeof record.status === 'string') change.status = record.status;
  if (typeof record.timestamp === 'string') change.timestamp = record.timestamp;
  return change;
}

export function parseServerChangedEvent(raw: string): ServerChange | null {
  return parseServerChange(raw);
}

/** Базовая последовательность 1 → 2 → 4 → 8 → 16 → 30 секунд. */
export const RECONNECT_BASE_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 30000] as const;
export const RECONNECT_MAX_DELAY_MS = 30000;
export const BACKOFF_MAX_MS = RECONNECT_MAX_DELAY_MS;

/**
 * Экспоненциальная задержка с jitter ±20% и жёстким потолком 30 секунд.
 * `attempt` нумеруется с нуля: 0 → ~1 с, 1 → ~2 с и т. д.
 */
export function reconnectDelay(
  attempt: number,
  random: () => number = Math.random,
): number {
  const index = Math.min(
    Math.max(0, Math.floor(attempt)),
    RECONNECT_BASE_DELAYS_MS.length - 1,
  );
  const base = RECONNECT_BASE_DELAYS_MS[index];
  const jittered = base * (0.8 + random() * 0.4);
  return Math.min(RECONNECT_MAX_DELAY_MS, Math.max(0, Math.round(jittered)));
}

export const backoffDelay = reconnectDelay;

function normalizeChangeType(type: string): string {
  return type
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[-\s]+/g, '_');
}

function pathMatches(path: string, prefixes: string[]): boolean {
  const normalized = path.toLowerCase();
  return prefixes.some((prefix) => normalized.startsWith(prefix));
}

/**
 * Какие открытые запросы имеет смысл обновить после события.
 * Неизвестный тип обновляет только оперативные экраны, а не весь кэш.
 */
export function isChangeRelevantToPath(path: string, type: string): boolean {
  const changeType = normalizeChangeType(type);
  if (!changeType) return false;

  if (changeType.includes('notification')) {
    return pathMatches(path, ['/notifications']);
  }
  if (
    changeType.includes('user') ||
    changeType.includes('people') ||
    changeType.includes('employee')
  ) {
    return pathMatches(path, ['/users', '/search', '/brigades']);
  }
  if (changeType.includes('maintenance_type') || changeType.includes('maintenancetype')) {
    return pathMatches(path, [
      '/maintenance-types',
      '/maintenance-schedule',
      '/schedule',
      '/analytics',
    ]);
  }
  if (changeType.includes('material')) {
    return pathMatches(path, [
      '/materials',
      '/analytics',
      '/dashboard',
      '/notifications',
      '/work-orders',
    ]);
  }
  if (changeType.includes('equipment')) {
    return pathMatches(path, [
      '/equipment',
      '/dashboard',
      '/analytics',
      '/search',
      '/work-orders',
      '/maintenance-schedule',
      '/notifications',
    ]);
  }
  if (changeType.includes('schedule') || changeType.includes('maintenance')) {
    return pathMatches(path, [
      '/maintenance-schedule',
      '/schedule',
      '/dashboard',
      '/analytics',
      '/equipment',
      '/notifications',
    ]);
  }
  if (changeType.includes('brigade')) {
    return pathMatches(path, [
      '/brigades',
      '/users',
      '/work-orders',
      '/dashboard',
      '/analytics',
    ]);
  }
  if (
    changeType.includes('work_order') ||
    changeType.includes('workorder') ||
    changeType.includes('order') ||
    changeType.includes('request')
  ) {
    return pathMatches(path, [
      '/work-orders',
      '/dashboard',
      '/analytics',
      '/search',
      '/notifications',
      '/maintenance-schedule',
    ]);
  }

  return pathMatches(path, ['/dashboard', '/work-orders', '/equipment', '/notifications']);
}

// ---------------------------------------------------------------------------
// Глобальная версия данных: один сигнал на changed, useApiQuery сам решает,
// что перезапросить (активные запросы обновляются без скелетонов).
// ---------------------------------------------------------------------------

let serverRevision = 0;
const revisionListeners = new Set<() => void>();

export function getServerRevision(): number {
  return serverRevision;
}

export function subscribeServerRevision(listener: () => void): () => void {
  revisionListeners.add(listener);
  return () => {
    revisionListeners.delete(listener);
  };
}

/** Вызывается провайдером на каждое событие `changed`. */
export function notifyServerChanged(_change?: ServerChange): void {
  serverRevision += 1;
  for (const listener of Array.from(revisionListeners)) {
    try {
      listener();
    } catch {
      // Ошибка одного подписчика не должна ломать обновление остальных.
    }
  }
}

/** Сбрасывает глобальную шину между изолированными unit-тестами. */
export function resetServerEventsForTests(): void {
  serverRevision = 0;
  revisionListeners.clear();
}

const HEARTBEAT_TIMEOUT_MS = 45_000;

export interface ServerEventStreamOptions {
  url: string;
  getToken: () => string | null;
  onStatus: (status: ServerEventsStatus) => void;
  onChanged: (change: ServerChange) => void;
  /** Проверка браузерного online; по умолчанию navigator.onLine. */
  online?: () => boolean;
}

/**
 * Один поток Server-Sent Events.
 *
 * EventSource не умеет Authorization, поэтому используется fetch + чтение
 * ReadableStream. При обрыве — экспоненциальный backoff с jitter, при
 * browser online/offline — пауза/возобновление. Провайдер приложения держит
 * ровно один экземпляр на всё приложение.
 */
export class ServerEventStream {
  private readonly options: ServerEventStreamOptions;
  private running = false;
  private attempt = 0;
  private generation = 0;
  private hasConnected = false;
  private controller: AbortController | null = null;
  private retryTimer: number | null = null;
  private heartbeatTimer: number | null = null;

  constructor(options: ServerEventStreamOptions) {
    this.options = options;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.attempt = 0;
    this.connect();
  }

  stop(): void {
    this.running = false;
    this.hasConnected = false;
    this.attempt = 0;
    this.generation += 1;
    this.clearRetry();
    this.abortCurrent();
  }

  /** Реакция на browser online/offline. */
  setOnline(online: boolean): void {
    if (!this.running) return;
    if (!online) {
      this.clearRetry();
      this.abortCurrent();
      this.options.onStatus('offline');
      return;
    }
    this.attempt = 0;
    this.clearRetry();
    // Повторный online может прийти, пока поток ещё жив: закрываем его,
    // чтобы на всё приложение оставалось ровно одно SSE-соединение.
    this.abortCurrent();
    this.connect();
  }

  /** Ручное переподключение (клик по индикатору). */
  reconnect(): void {
    if (!this.running) return;
    this.attempt = 0;
    this.clearRetry();
    this.abortCurrent();
    this.connect();
  }

  private isOnline(): boolean {
    if (this.options.online) return this.options.online();
    return typeof navigator === 'undefined' ? true : navigator.onLine;
  }

  private connect = (): void => {
    if (!this.running) return;

    if (!this.isOnline()) {
      this.options.onStatus('offline');
      return;
    }

    const token = this.options.getToken();
    if (!token) {
      this.options.onStatus('offline');
      return;
    }

    const generation = ++this.generation;
    this.clearRetry();

    const controller = new AbortController();
    this.controller = controller;
    this.options.onStatus(this.hasConnected ? 'reconnecting' : 'connecting');
    void this.run(generation, controller, token);
  };

  private async run(
    generation: number,
    controller: AbortController,
    token: string,
  ): Promise<void> {
    try {
      const response = await fetch(this.options.url, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'text/event-stream',
          Authorization: 'Bearer ' + token,
          'Cache-Control': 'no-cache',
        },
        signal: controller.signal,
      });

      if (generation !== this.generation) return;

      if (response.status === 401) {
        const refreshed = await refreshSession();
        if (generation !== this.generation) return;
        if (refreshed) {
          this.attempt = 0;
          this.scheduleReconnect(0);
        } else {
          this.options.onStatus('offline');
        }
        return;
      }

      if (response.status === 429) {
        const retryAfter = parseRetryAfter(response.headers.get('Retry-After'));
        this.scheduleReconnect(Math.max(0, retryAfter ?? 1) * 1000);
        return;
      }

      if (!response.ok || !response.body) {
        throw new Error('SSE HTTP ' + response.status);
      }

      this.armHeartbeat(controller);
      await this.readStream(response.body, controller, generation);
      if (generation !== this.generation) return;
      this.scheduleReconnect();
    } catch {
      if (generation !== this.generation || !this.running) return;
      this.scheduleReconnect();
    } finally {
      this.clearHeartbeat();
      if (generation === this.generation) this.controller = null;
    }
  }

  private async readStream(
    body: ReadableStream<Uint8Array>,
    controller: AbortController,
    generation: number,
  ): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();

    try {
      while (this.running && generation === this.generation) {
        const { value, done } = await reader.read();
        if (done) break;
        this.armHeartbeat(controller);
        for (const event of parser.push(decoder.decode(value, { stream: true }))) {
          this.handleEvent(event);
        }
      }
      const tail = decoder.decode();
      if (tail) {
        for (const event of parser.push(tail)) this.handleEvent(event);
      }
      // Последнее событие может прийти без завершающей пустой строки.
      for (const event of parser.flush()) this.handleEvent(event);
    } finally {
      reader.releaseLock();
    }
  }

  private handleEvent(event: SseEvent): void {
    if (event.event === 'ready') {
      const reconnected = this.hasConnected;
      this.hasConnected = true;
      this.attempt = 0;
      this.options.onStatus('online');
      // Пока связи не было, сервер мог опубликовать события, которых мы не
      // увидели: после переподключения принудительно перечитываем данные.
      if (reconnected) {
        this.options.onChanged({
          type: 'resync',
          status: 'online',
          timestamp: new Date().toISOString(),
        });
      }
      return;
    }
    if (event.event !== 'changed' && event.event !== 'message') return;

    const change = parseServerChange(event.data);
    if (!change) return;

    this.hasConnected = true;
    this.attempt = 0;
    this.options.onStatus('online');
    this.options.onChanged(change);
  }

  private scheduleReconnect(delayMs?: number): void {
    if (!this.running) return;

    if (!this.isOnline()) {
      this.options.onStatus('offline');
      return;
    }

    this.options.onStatus('reconnecting');
    const delay = delayMs ?? reconnectDelay(this.attempt);
    if (delayMs === undefined) this.attempt += 1;

    this.clearRetry();
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  private armHeartbeat(controller: AbortController): void {
    this.clearHeartbeat();
    this.heartbeatTimer = window.setTimeout(() => {
      if (this.controller === controller) controller.abort();
    }, HEARTBEAT_TIMEOUT_MS);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer === null) return;
    window.clearTimeout(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private clearRetry(): void {
    if (this.retryTimer === null) return;
    window.clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private abortCurrent(): void {
    this.generation += 1;
    this.clearHeartbeat();
    if (!this.controller) return;
    const controller = this.controller;
    this.controller = null;
    controller.abort();
  }
}
