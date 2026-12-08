import { beforeEach, describe, expect, it } from 'vitest';
import {
  BACKOFF_MAX_MS,
  backoffDelay,
  createSseParser,
  getServerRevision,
  notifyServerChanged,
  parseServerChangedEvent,
  resetServerEventsForTests,
  subscribeServerRevision,
} from './serverEvents';

describe('SSE parser', () => {
  it('разбирает ready и несколько событий из одного чанка', () => {
    const parser = createSseParser();
    const events = parser.push(
      'event: ready\ndata: {}\n\n' +
        'event: changed\ndata: {"type":"work_order","id":"Z-1"}\n\n',
    );

    expect(events).toEqual([
      { event: 'ready', data: '{}' },
      { event: 'changed', data: '{"type":"work_order","id":"Z-1"}' },
    ]);
  });

  it('склеивает событие, разрезанное между чанками, и понимает CRLF', () => {
    const parser = createSseParser();

    expect(parser.push('event: cha')).toEqual([]);
    expect(parser.push('nged\r\ndata: {"type":')).toEqual([]);
    expect(parser.push('"equipment"}\r\n\r\n')).toEqual([
      { event: 'changed', data: '{"type":"equipment"}' },
    ]);
  });

  it('игнорирует heartbeat-комментарии', () => {
    const parser = createSseParser();
    expect(parser.push(': heartbeat\n\n')).toEqual([]);
    expect(parser.push(':\n\n')).toEqual([]);
    expect(parser.push('event: ready\ndata: ok\n\n')).toEqual([
      { event: 'ready', data: 'ok' },
    ]);
  });

  it('поддерживает многострочное data, id и retry', () => {
    const parser = createSseParser();
    const events = parser.push(
      'id: 42\nretry: 5000\nevent: changed\ndata: line1\ndata: line2\n\n',
    );

    expect(events).toEqual([
      { event: 'changed', data: 'line1\nline2', id: '42', retry: 5000 },
    ]);
  });

  it('flush отдаёт событие без завершающей пустой строки', () => {
    const parser = createSseParser();
    expect(parser.push('data: tail')).toEqual([]);
    expect(parser.flush()).toEqual([{ event: 'message', data: 'tail' }]);
  });

  it('не путает одиночный CR в конце чанка с CRLF', () => {
    const parser = createSseParser();
    expect(parser.push('data: a\r')).toEqual([]);
    expect(parser.push('\ndata: b\r\n\r\n')).toEqual([
      { event: 'message', data: 'a\nb' },
    ]);
  });

  it('reset очищает недописанное событие', () => {
    const parser = createSseParser();
    parser.push('event: changed\ndata: partial');
    parser.reset();
    expect(parser.push('\n\n')).toEqual([]);
  });
});

describe('changed-событие', () => {
  it('разбирает контракт {type,id,status,timestamp}', () => {
    expect(
      parseServerChangedEvent(
        '{"type":"work_order","id":"Z-2027-00001","status":"in_progress","timestamp":"2027-01-01T10:00:00Z"}',
      ),
    ).toEqual({
      type: 'work_order',
      id: 'Z-2027-00001',
      status: 'in_progress',
      timestamp: '2027-01-01T10:00:00Z',
    });
  });

  it('возвращает null для мусора без type', () => {
    expect(parseServerChangedEvent('not json')).toBeNull();
    expect(parseServerChangedEvent('{"id":"x"}')).toBeNull();
    expect(parseServerChangedEvent('[]')).toBeNull();
  });
});

describe('backoff', () => {
  it('даёт 1, 2, 4, 8, 16 секунд при jitter = 1', () => {
    const middle = () => 0.5;
    expect([0, 1, 2, 3, 4].map((attempt) => backoffDelay(attempt, middle))).toEqual([
      1000, 2000, 4000, 8000, 16000,
    ]);
  });

  it('добавляет jitter в пределах ±20 % и не превышает 30 секунд', () => {
    expect(backoffDelay(0, () => 0)).toBe(800);
    expect(backoffDelay(0, () => 1)).toBe(1200);
    expect(backoffDelay(10, () => 1)).toBe(BACKOFF_MAX_MS);
    expect(backoffDelay(10, () => 0)).toBe(24000);
    expect(backoffDelay(100, () => 0.5)).toBe(30000);
  });

  it('защищён от отрицательного и дробного attempt', () => {
    expect(backoffDelay(-5, () => 0.5)).toBe(1000);
    expect(backoffDelay(1.9, () => 0.5)).toBe(2000);
  });
});

describe('шина изменений', () => {
  beforeEach(() => {
    resetServerEventsForTests();
  });

  it('увеличивает версию и уведомляет подписчиков', () => {
    const versions: number[] = [];
    const unsubscribe = subscribeServerRevision(() => versions.push(getServerRevision()));
    expect(getServerRevision()).toBe(0);

    notifyServerChanged({ type: 'work_order', id: 'Z-1' });
    notifyServerChanged({ type: 'equipment', id: 'EQ-1' });

    expect(versions).toEqual([1, 2]);
    expect(getServerRevision()).toBe(2);

    unsubscribe();
    notifyServerChanged({ type: 'notification' });
    expect(versions).toEqual([1, 2]);
  });
});
