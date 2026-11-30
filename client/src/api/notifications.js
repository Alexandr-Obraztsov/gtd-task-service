import { http } from './http';

// Пустые параметры (unreadOnly: '') не отправляются на сервер.
function compact(params) {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== '' && value != null));
}

export async function listNotifications({ unreadOnly, limit, offset } = {}, signal) {
  const { data } = await http.get('/notifications', { params: compact({ unreadOnly, limit, offset }), signal });
  return data;
}

export async function getUnreadCount(signal) {
  const { data } = await http.get('/notifications/unread-count', { signal });
  return data;
}

// 204 без тела: помечает все свои непрочитанные уведомления прочитанными.
export async function markAllRead() {
  await http.patch('/notifications/read-all');
}

export async function markRead(id) {
  const { data } = await http.patch(`/notifications/${id}/read`);
  return data;
}

export async function deleteNotification(id) {
  await http.delete(`/notifications/${id}`);
}
