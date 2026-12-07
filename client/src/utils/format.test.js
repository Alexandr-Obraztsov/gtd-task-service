import { describe, expect, test } from 'vitest';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_VALUES,
  STATUS_LABELS,
  STATUS_VALUES,
  formatDate,
  formatShort,
  formatDateTime,
  fromInputValue,
  toInputValue,
} from './format';

describe('статусы', () => {
  test('шесть статусов GTD с русскими подписями', () => {
    expect(STATUS_VALUES).toEqual(['inbox', 'next', 'waiting', 'scheduled', 'someday', 'done']);
    expect(STATUS_LABELS.inbox).toBe('Входящие');
    expect(STATUS_LABELS.next).toBe('Следующие');
    expect(STATUS_LABELS.waiting).toBe('Жду');
    expect(STATUS_LABELS.scheduled).toBe('Запланировано');
    expect(STATUS_LABELS.someday).toBe('Когда-нибудь');
    expect(STATUS_LABELS.done).toBe('Готово');
  });
});

describe('статусы проекта', () => {
  test('три статуса проекта с русскими подписями', () => {
    expect(PROJECT_STATUS_VALUES).toEqual(['active', 'someday', 'done']);
    expect(PROJECT_STATUS_LABELS.active).toBe('Активен');
    expect(PROJECT_STATUS_LABELS.someday).toBe('Когда-нибудь');
    expect(PROJECT_STATUS_LABELS.done).toBe('Завершён');
  });
});

describe('formatDateTime', () => {
  test('пустое значение — тире', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime(undefined)).toBe('—');
    expect(formatDateTime('')).toBe('—');
  });

  test('дата со временем форматируется в русской локали', () => {
    const iso = new Date(2026, 4, 15, 10, 30).toISOString();
    const formatted = formatDateTime(iso);
    expect(formatted).not.toBe('—');
    expect(formatted).toMatch(/2026/);
    expect(formatted).toMatch(/15/);
    expect(formatted).toMatch(/10/); // время присутствует
  });

  test('formatDate показывает тот же формат даты со временем', () => {
    const iso = new Date(2026, 4, 15, 10, 30).toISOString();
    expect(formatDate(iso)).toBe(formatDateTime(iso));
  });
});

describe('formatDate', () => {
  test('пустое значение — тире', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate('')).toBe('—');
  });

  test('дата форматируется в русской локали', () => {
    const iso = new Date(2026, 4, 15, 10, 30).toISOString();
    const formatted = formatDate(iso);
    expect(formatted).not.toBe('—');
    expect(formatted).toMatch(/2026/);
    expect(formatted).toMatch(/15/);
  });
});

describe('toInputValue / fromInputValue', () => {
  test('ISO переводится в значение datetime-local в локальном времени', () => {
    const local = new Date(2026, 4, 3, 9, 5);
    expect(toInputValue(local.toISOString())).toBe('2026-05-03T09:05');
  });

  test('однозначные части дополняются нулями', () => {
    const local = new Date(2026, 0, 7, 8, 4);
    expect(toInputValue(local.toISOString())).toBe('2026-01-07T08:04');
  });

  test('пустое значение — пустая строка', () => {
    expect(toInputValue(null)).toBe('');
    expect(toInputValue('')).toBe('');
  });

  test('значение datetime-local переводится в ISO (UTC)', () => {
    expect(fromInputValue('2026-05-03T09:05')).toBe(new Date(2026, 4, 3, 9, 5).toISOString());
  });

  test('пустое значение — null', () => {
    expect(fromInputValue('')).toBeNull();
    expect(fromInputValue(null)).toBeNull();
  });

  test('преобразования туда-обратно сохраняют момент времени', () => {
    const original = new Date(2026, 11, 31, 23, 59).toISOString();
    expect(fromInputValue(toInputValue(original))).toBe(original);
  });
});

describe('formatShort', () => {
  test('пустое значение — тире', () => {
    expect(formatShort(null)).toBe('—');
    expect(formatShort('')).toBe('—');
  });

  test('дата со временем в локальном времени: ДД.ММ.ГГГГ, ЧЧ:ММ', () => {
    const iso = '2026-11-28T15:00:00Z';
    const expected = formatShort(iso);
    const date = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    expect(expected).toBe(
      `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`,
    );
    expect(expected).toMatch(/^\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}$/);
  });
});
