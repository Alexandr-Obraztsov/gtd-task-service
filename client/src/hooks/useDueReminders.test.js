import { act, renderHook, waitFor } from '@testing-library/react';
import { CanceledError } from 'axios';
import { afterEach, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listDueReminders: vi.fn(),
}));

vi.mock('../api/tasks', () => ({ listDueReminders: mocks.listDueReminders }));

import { useDueReminders } from './useDueReminders';

const PAGE = { items: [{ id: 1, title: 'Оплатить счёт', status: 'waiting' }], total: 1 };

function setHidden(hidden) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
}

beforeEach(() => {
  vi.useFakeTimers();
  setHidden(false);
  mocks.listDueReminders.mockReset().mockResolvedValue(PAGE);
});

afterEach(() => {
  vi.useRealTimers();
  setHidden(false);
});

test('первая загрузка выполняется сразу при монтировании', async () => {
  const { result } = renderHook(() => useDueReminders());
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(1);
  await act(async () => {});
  expect(result.current.items).toHaveLength(1);
  expect(result.current.loading).toBe(false);
  expect(result.current.error).toBeNull();
});

test('опрос повторяется раз в 30 секунд', async () => {
  renderHook(() => useDueReminders());
  await act(async () => {});
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(1);
  await act(async () => {
    vi.advanceTimersByTime(30000);
  });
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(2);
  await act(async () => {
    vi.advanceTimersByTime(30000);
  });
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(3);
});

test('скрытая вкладка не опрашивается', async () => {
  setHidden(true);
  renderHook(() => useDueReminders());
  await act(async () => {});
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(1); // начальная загрузка всё равно выполняется
  await act(async () => {
    vi.advanceTimersByTime(60000);
  });
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(1); // interval не опрашивает
  await act(async () => {
    vi.advanceTimersByTime(60000);
  });
  setHidden(false);
  await act(async () => {
    vi.advanceTimersByTime(30000);
  });
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(2); // вернулись на вкладку — опрос возобновился
});

test('ошибка загрузки попадает в состояние', async () => {
  mocks.listDueReminders.mockRejectedValueOnce(new Error('сеть недоступна'));
  const { result } = renderHook(() => useDueReminders());
  await act(async () => {}); // waitFor не используется: под фейковыми таймерами его интервал не тикает
  expect(result.current.error).not.toBeNull();
  expect(result.current.error.message).toBe('Нет связи с сервером. Проверьте подключение.');
  expect(result.current.loading).toBe(false);
});

test('отменённый запрос не считается ошибкой', async () => {
  mocks.listDueReminders.mockRejectedValueOnce(new CanceledError());
  const { result } = renderHook(() => useDueReminders());
  await act(async () => {});
  expect(result.current.error).toBeNull();
});

test('reload перезапускает загрузку и опрос заново', async () => {
  const { result } = renderHook(() => useDueReminders());
  await act(async () => {});
  act(() => {
    result.current.reload();
  });
  await act(async () => {});
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(2);
  await act(async () => {
    vi.advanceTimersByTime(30000);
  });
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(3);
});

test('размонтирование останавливает опрос и отменяет незавершённый запрос', async () => {
  let resolveLoad;
  mocks.listDueReminders.mockImplementationOnce(() => new Promise((resolve) => (resolveLoad = resolve)));
  const { unmount } = renderHook(() => useDueReminders());
  unmount();
  await act(async () => {
    resolveLoad(PAGE);
  });
  await act(async () => {
    vi.advanceTimersByTime(120000);
  });
  expect(mocks.listDueReminders).toHaveBeenCalledTimes(1); // после размонтирования новых запросов нет
});
