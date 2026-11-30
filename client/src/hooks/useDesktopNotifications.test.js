import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import { PERMISSION_TEXTS, useDesktopNotifications } from './useDesktopNotifications';

// Подмена window.Notification: jsdom его не реализует.
class FakeNotification {
  constructor(title, options) {
    FakeNotification.created.push({ title, options });
  }
}
FakeNotification.created = [];
FakeNotification.permission = 'default';
FakeNotification.requestPermission = vi.fn(() => Promise.resolve('granted'));

function installNotification(permission) {
  FakeNotification.created = [];
  FakeNotification.permission = permission;
  window.Notification = FakeNotification;
}

beforeEach(() => {
  FakeNotification.requestPermission.mockClear();
});

afterEach(() => {
  delete window.Notification;
});

test('в браузере без Notification API supported=false, состояние unsupported', () => {
  const { result } = renderHook(() => useDesktopNotifications(0));
  expect(result.current.supported).toBe(false);
  expect(result.current.permission).toBe('unsupported');
});

test('при монтировании разрешение читается из Notification.permission', () => {
  installNotification('denied');
  const { result } = renderHook(() => useDesktopNotifications(3));
  expect(result.current.supported).toBe(true);
  expect(result.current.permission).toBe('denied');
});

test('рост непрочитанных при granted показывает уведомление браузера', () => {
  installNotification('granted');
  const { rerender } = renderHook(({ count }) => useDesktopNotifications(count), { initialProps: { count: 2 } });
  rerender({ count: 5 });
  expect(FakeNotification.created).toHaveLength(1);
  expect(FakeNotification.created[0].title).toBe('GTD Tasks');
  expect(FakeNotification.created[0].options.body).toContain('5');
});

test('первая установка счётчика уведомление не создаёт', () => {
  installNotification('granted');
  renderHook(({ count }) => useDesktopNotifications(count), { initialProps: { count: 4 } });
  expect(FakeNotification.created).toHaveLength(0);
});

test('уменьшение и неизменное значение уведомление не создают', () => {
  installNotification('granted');
  const { rerender } = renderHook(({ count }) => useDesktopNotifications(count), { initialProps: { count: 4 } });
  rerender({ count: 2 });
  rerender({ count: 2 });
  expect(FakeNotification.created).toHaveLength(0);
});

test('при разрешении «по умолчанию» рост счётчика уведомление не создаёт', () => {
  installNotification('default');
  const { rerender } = renderHook(({ count }) => useDesktopNotifications(count), { initialProps: { count: 1 } });
  rerender({ count: 9 });
  expect(FakeNotification.created).toHaveLength(0);
});

test('при запрещённом разрешении рост счётчика уведомление не создаёт', () => {
  installNotification('denied');
  const { rerender } = renderHook(({ count }) => useDesktopNotifications(count), { initialProps: { count: 1 } });
  rerender({ count: 9 });
  expect(FakeNotification.created).toHaveLength(0);
});

test('requestPermission запрашивает разрешение и обновляет состояние на granted', async () => {
  installNotification('default');
  const { result } = renderHook(() => useDesktopNotifications(0));
  expect(result.current.permission).toBe('default');
  act(() => {
    result.current.requestPermission();
  });
  expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
  await act(async () => {});
  expect(result.current.permission).toBe('granted');
});

test('requestPermission при granted повторный запрос не отправляет', () => {
  installNotification('granted');
  const { result } = renderHook(() => useDesktopNotifications(0));
  act(() => {
    result.current.requestPermission();
  });
  expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
});

test('отклонённый запрос разрешения не роняет хук и оставляет состояние «по умолчанию»', async () => {
  installNotification('default');
  FakeNotification.requestPermission.mockImplementationOnce(() => Promise.reject(new Error('запрос прерван')));
  const { result } = renderHook(() => useDesktopNotifications(0));
  act(() => {
    result.current.requestPermission();
  });
  await act(async () => {});
  expect(result.current.permission).toBe('default');
});

test('requestPermission без поддержки Notification ничего не делает', () => {
  const { result } = renderHook(() => useDesktopNotifications(0));
  act(() => {
    result.current.requestPermission();
  });
  expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
});

test('тексты состояний содержат «по умолчанию», «разрешено», «запрещено»', () => {
  expect(PERMISSION_TEXTS.default).toContain('по умолчанию');
  expect(PERMISSION_TEXTS.granted).toContain('разрешено');
  expect(PERMISSION_TEXTS.denied).toContain('запрещено');
});
