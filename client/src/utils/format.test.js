import { describe, expect, test } from 'vitest';
import { STATUS_LABELS, STATUS_VALUES, formatDate, fromInputValue, toInputValue } from './format';

describe('статусы', () => {
  test('шесть статусов GTD с русскими подписями', () => {
    expect(STATUS_VALUES).toEqual(['inbox', 'next', 'waiting', 'scheduled', 'someday', 'done']);
    expect(STATUS_LABELS.inbox).toBe('Входящие');
    expect(STATUS_LABELS.next).toBe('Следующие');
    expect(STATUS_LABELS.waiting).toBe('Ожидание');
    expect(STATUS_LABELS.scheduled).toBe('Запланировано');
    expect(STATUS_LABELS.someday).toBe('Когда-нибудь');
    expect(STATUS_LABELS.done).toBe('Готово');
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
