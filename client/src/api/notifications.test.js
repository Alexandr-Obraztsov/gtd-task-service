import { beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

vi.mock('./http', () => ({ http: mocks.http }));

import { listNotifications, getUnreadCount, markAllRead, markRead, deleteNotification } from './notifications';

const PAGE = {
  items: [{ id: 9, type: 'due', title: 'Сдать отчёт', message: 'Наступил срок: Сдать отчёт', readAt: null }],
  total: 2,
  unreadCount: 1,
  limit: 50,
  offset: 0,
};

beforeEach(() => {
  mocks.http.get.mockReset();
  mocks.http.post.mockReset();
  mocks.http.patch.mockReset();
  mocks.http.delete.mockReset();
});

test('listNotifications запрашивает GET /notifications с параметрами и возвращает страницу', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  const controller = new AbortController();
  const page = await listNotifications({ unreadOnly: true, limit: 10, offset: 0 }, controller.signal);
  expect(page).toEqual(PAGE);
  expect(mocks.http.get).toHaveBeenCalledTimes(1);
  expect(mocks.http.get).toHaveBeenCalledWith('/notifications', {
    params: { unreadOnly: true, limit: 10, offset: 0 },
    signal: controller.signal,
  });
});

test('listNotifications отбрасывает пустые параметры', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  await listNotifications({ unreadOnly: false, limit: undefined, offset: '' });
  expect(mocks.http.get).toHaveBeenCalledWith('/notifications', { params: { unreadOnly: false }, signal: undefined });
});

test('getUnreadCount запрашивает GET /notifications/unread-count', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: { unreadCount: 4 } });
  const controller = new AbortController();
  const data = await getUnreadCount(controller.signal);
  expect(data).toEqual({ unreadCount: 4 });
  expect(mocks.http.get).toHaveBeenCalledWith('/notifications/unread-count', { signal: controller.signal });
});

test('markAllRead отправляет PATCH /notifications/read-all и ничего не возвращает', async () => {
  mocks.http.patch.mockResolvedValueOnce({ data: undefined });
  await expect(markAllRead()).resolves.toBeUndefined();
  expect(mocks.http.patch).toHaveBeenCalledTimes(1);
  expect(mocks.http.patch).toHaveBeenCalledWith('/notifications/read-all');
});

test('markRead отправляет PATCH /notifications/:id/read и возвращает уведомление', async () => {
  const readNotification = { ...PAGE.items[0], readAt: '2026-01-01T10:00:00.000Z' };
  mocks.http.patch.mockResolvedValueOnce({ data: readNotification });
  const notification = await markRead(9);
  expect(notification).toEqual(readNotification);
  expect(mocks.http.patch).toHaveBeenCalledWith('/notifications/9/read');
});

test('deleteNotification отправляет DELETE /notifications/:id и ничего не возвращает', async () => {
  mocks.http.delete.mockResolvedValueOnce({ data: undefined });
  await expect(deleteNotification(9)).resolves.toBeUndefined();
  expect(mocks.http.delete).toHaveBeenCalledWith('/notifications/9');
});
