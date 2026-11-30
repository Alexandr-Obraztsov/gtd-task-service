import { act, renderHook, waitFor } from '@testing-library/react';
import { CanceledError } from 'axios';
import { afterEach, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUnreadCount: vi.fn(),
}));

vi.mock('../api/notifications', () => ({ getUnreadCount: mocks.getUnreadCount }));

import { useNotifications } from './useNotifications';

function setHidden(hidden) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
}

beforeEach(() => {
  vi.useFakeTimers();
  setHidden(false);
  mocks.getUnreadCount.mockReset().mockResolvedValue({ unreadCount: 3 });
});

afterEach(() => {
  vi.useRealTimers();
  setHidden(false);
});

test('первая загрузка выполняется сразу при монтировании', async () => {
  const { result } = renderHook(() => useNotifications());
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1);
  await act(async () => {});
  expect(result.current.unreadCount).toBe(3);
  expect(result.current.loading).toBe(false);
  expect(result.current.error).toBeNull();
});

test('опрос повторяется раз в 30 секунд', async () => {
  renderHook(() => useNotifications());
  await act(async () => {});
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1);
  await act(async () => {
    vi.advanceTimersByTime(30000);
  });
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(2);
  await act(async () => {
    vi.advanceTimersByTime(30000);
  });
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(3);
});

test('скрытая вкладка не опрашивается', async () => {
  setHidden(true);
  renderHook(() => useNotifications());
  await act(async () => {});
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1); // начальная загрузка всё равно выполняется
  await act(async () => {
    vi.advanceTimersByTime(60000);
  });
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1); // interval не опрашивает
  await act(async () => {
    vi.advanceTimersByTime(60000);
  });
  setHidden(false);
  await act(async () => {
    vi.advanceTimersByTime(30000);
  });
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(2); // вернулись на вкладку — опрос возобновился
});

test('ошибка загрузки попадает в состояние', async () => {
  mocks.getUnreadCount.mockRejectedValueOnce(new Error('сеть недоступна'));
  const { result } = renderHook(() => useNotifications());
  await act(async () => {}); // waitFor не используется: под фейковыми таймерами его интервал не тикает
  expect(result.current.error).not.toBeNull();
  expect(result.current.error.message).toBe('Нет связи с сервером. Проверьте подключение.');
  expect(result.current.loading).toBe(false);
});

test('отменённый запрос не считается ошибкой', async () => {
  mocks.getUnreadCount.mockRejectedValueOnce(new CanceledError());
  const { result } = renderHook(() => useNotifications());
  await act(async () => {});
  expect(result.current.error).toBeNull();
});

test('reload перезапускает загрузку и опрос заново', async () => {
  const { result } = renderHook(() => useNotifications());
  await act(async () => {});
  act(() => {
    result.current.reload();
  });
  await act(async () => {});
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(2);
  await act(async () => {
    vi.advanceTimersByTime(30000);
  });
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(3);
});

test('размонтирование останавливает опрос и отменяет незавершённый запрос', async () => {
  let resolveLoad;
  mocks.getUnreadCount.mockImplementationOnce(() => new Promise((resolve) => (resolveLoad = resolve)));
  const { unmount } = renderHook(() => useNotifications());
  unmount();
  await act(async () => {
    resolveLoad({ unreadCount: 1 });
  });
  await act(async () => {
    vi.advanceTimersByTime(120000);
  });
  expect(mocks.getUnreadCount).toHaveBeenCalledTimes(1); // после размонтирования новых запросов нет
});
