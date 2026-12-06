import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatDuration,
  formatHours,
  formatMoney,
  formatNumber,
  formatRelative,
} from './format';

describe('format utils', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 2, 9, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('formatDate: форматирует ISO-дату и возвращает «—» для пустых значений', () => {
    expect(formatDate('2027-03-09')).toBe('09.03.2027');
    expect(formatDate(new Date(2027, 2, 9))).toBe('09.03.2027');
    expect(formatDate('')).toBe('—');
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate('не-дата')).toBe('—');
  });

  it('formatDateTime: дата и время, «—» для некорректного ввода', () => {
    expect(formatDateTime('2027-03-09T14:30:00')).toBe('09.03.2027 14:30');
    expect(formatDateTime('')).toBe('—');
    expect(formatDateTime('не-дата')).toBe('—');
  });

  it('formatNumber: ru-RU, пробел тысяч и запятая', () => {
    expect(formatNumber(1234.56, 2)).toBe('1 234,56');
    expect(formatNumber(1234567)).toBe('1 234 567');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(3.14159, 1)).toBe('3,1');
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
    expect(formatNumber(Number.NaN)).toBe('—');
  });

  it('formatMoney: рубли и «—» для пустых значений', () => {
    expect(formatMoney(18000)).toBe('18 000 ₽');
    expect(formatMoney(0)).toBe('0 ₽');
    expect(formatMoney(null)).toBe('—');
  });

  it('formatHours: целые и дробные часы', () => {
    expect(formatHours(142)).toBe('142 ч');
    expect(formatHours(3.44)).toBe('3,4 ч');
    expect(formatHours(undefined)).toBe('—');
  });

  it('formatDuration: дни с одним знаком после запятой', () => {
    expect(formatDuration(3.44)).toBe('3,4 дн.');
    expect(formatDuration(0)).toBe('0 дн.');
    expect(formatDuration(null)).toBe('—');
  });

  it('formatRelative: прошлое, будущее и старые даты', () => {
    const now = Date.now();
    expect(formatRelative(new Date(now - 30_000))).toBe('только что');
    expect(formatRelative(new Date(now - 30 * 60_000))).toBe('30 мин назад');
    expect(formatRelative(new Date(now - 2 * 3_600_000))).toBe('2 ч назад');
    expect(formatRelative(new Date(now - 3 * 86_400_000))).toBe('3 дн. назад');
    expect(formatRelative(new Date(now + 2 * 3_600_000))).toBe('через 2 ч');
    expect(formatRelative(new Date(now - 10 * 86_400_000))).toBe(formatDate(new Date(now - 10 * 86_400_000)));
    expect(formatRelative('')).toBe('—');
  });
});
