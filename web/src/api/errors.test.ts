import { describe, expect, it } from 'vitest';
import { ApiError } from './client';
import {
  describeApiError,
  extractFieldErrors,
  extractImportErrors,
  importErrorsFromError,
  normalizeFieldName,
  pickFieldError,
} from './errors';

describe('describeApiError', () => {
  it('400 сохраняет серверное сообщение (details разбираются отдельно)', () => {
    expect(describeApiError(new ApiError('Поле email обязательно', 400, 'VALIDATION_ERROR'))).toBe(
      'Поле email обязательно',
    );
  });

  it('401 сохраняет текущее серверное поведение', () => {
    expect(describeApiError(new ApiError('Требуется авторизация.', 401, 'UNAUTHORIZED'))).toBe(
      'Требуется авторизация.',
    );
  });

  it('403 показывает «Недостаточно прав»', () => {
    expect(describeApiError(new ApiError('Forbidden', 403, 'FORBIDDEN'))).toBe(
      'Недостаточно прав.',
    );
  });

  it('404 показывает «Не найдено»', () => {
    expect(describeApiError(new ApiError('Заявка не найдена', 404, 'NOT_FOUND'))).toBe(
      'Не найдено.',
    );
  });

  it('409 сохраняет конкретику конфликта, иначе даёт общий текст', () => {
    expect(
      describeApiError(new ApiError('Бригада занята в пересекающийся период', 409, 'CONFLICT')),
    ).toBe('Бригада занята в пересекающийся период');
    expect(describeApiError(new ApiError('', 409, 'CONFLICT'))).toContain('Конфликт данных');
  });

  it('429 сохраняет сообщение с Retry-After, подготовленное клиентом', () => {
    expect(
      describeApiError(
        new ApiError('Слишком много запросов. Повторите через 7 с.', 429, 'RATE_LIMITED', undefined, 7),
      ),
    ).toBe('Слишком много запросов. Повторите через 7 с.');
  });

  it('429 дополняет сообщение из retryAfter, если клиент не успел это сделать', () => {
    expect(
      describeApiError(new ApiError('Слишком много запросов.', 429, 'RATE_LIMITED', undefined, 12)),
    ).toBe('Слишком много запросов. Повторите через 12 с.');
  });

  it('500 и другие 5xx дают текст из ТЗ', () => {
    expect(describeApiError(new ApiError('Внутренняя ошибка сервера', 500))).toBe(
      'Сервер временно недоступен. Попробуйте позже.',
    );
    expect(describeApiError(new ApiError('Bad gateway', 502))).toBe(
      'Сервер временно недоступен. Попробуйте позже.',
    );
  });

  it('сетевая ошибка и неизвестное значение обрабатываются', () => {
    expect(describeApiError(new ApiError('network', 0, 'NETWORK_ERROR'))).toContain(
      'Ошибка соединения',
    );
    expect(describeApiError(new Error('Неожиданный сбой'))).toBe('Неожиданный сбой');
    expect(describeApiError(null, 'Запасной текст')).toBe('Запасной текст');
  });
});

describe('extractFieldErrors', () => {
  it('читает массив {field, message}', () => {
    const errors = extractFieldErrors([
      { field: 'email', message: 'Обязательное поле' },
      { field: 'password', message: 'Минимум 8 символов' },
    ]);
    expect(errors).toEqual({
      email: 'Обязательное поле',
      password: 'Минимум 8 символов',
    });
  });

  it('нормализует snake_case, camelCase и вложенные errors', () => {
    const errors = extractFieldErrors({
      planned_end: 'Дата окончания раньше начала',
      errors: { EquipmentId: ['Выберите оборудование'] },
    });
    expect(errors).toEqual({
      plannedend: 'Дата окончания раньше начала',
      equipmentid: 'Выберите оборудование',
    });
    expect(pickFieldError(errors, 'plannedEnd', 'planned_end')).toBe(
      'Дата окончания раньше начала',
    );
    expect(pickFieldError(errors, 'equipmentId')).toBe('Выберите оборудование');
  });

  it('читает массив строк и propertyName', () => {
    const errors = extractFieldErrors([
      { propertyName: 'quantity', errors: ['Должно быть числом'] },
      { name: 'unit', message: 'Укажите единицу' },
    ]);
    expect(errors.quantity).toBe('Должно быть числом');
    expect(errors.unit).toBe('Укажите единицу');
  });

  it('не считает построчные ошибки импорта ошибками полей', () => {
    expect(
      extractFieldErrors([
        { row: 2, message: 'Дубликат инвентарного номера' },
        { row: 5, message: 'Неизвестный цех' },
      ]),
    ).toEqual({});
  });

  it('normalizeFieldName убирает индексы и разделители', () => {
    expect(normalizeFieldName('$.materials[0].quantity')).toBe('materialsquantity');
    expect(normalizeFieldName('planned-end')).toBe('plannedend');
  });
});

describe('extractImportErrors', () => {
  it('разбирает построчные ошибки из details', () => {
    const details = [
      { row: 2, message: 'Дубликат инвентарного номера' },
      { row: 5, message: 'Неизвестный цех' },
    ];
    expect(extractImportErrors(details)).toEqual([
      { row: 2, message: 'Дубликат инвентарного номера' },
      { row: 5, message: 'Неизвестный цех' },
    ]);
  });

  it('поддерживает строковый номер и вложенный errors', () => {
    expect(
      extractImportErrors({ errors: [{ line: '3', message: 'Некорректная дата' }] }),
    ).toEqual([{ row: 3, message: 'Некорректная дата' }]);
  });

  it('достаёт details из ApiError', () => {
    const error = new ApiError('Импорт отменён', 400, 'VALIDATION_ERROR', [
      { row: 1, message: 'Нет колонки name' },
    ]);
    expect(importErrorsFromError(error)).toEqual([{ row: 1, message: 'Нет колонки name' }]);
    expect(importErrorsFromError(new Error('x'))).toEqual([]);
  });
});
