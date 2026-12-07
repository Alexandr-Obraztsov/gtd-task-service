import { http } from './http';

// Пустые параметры (role: '') не отправляются на сервер.
function compact(params) {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== '' && value != null));
}

export async function listUsers({ role, limit, offset } = {}, signal) {
  const { data } = await http.get('/users', { params: compact({ role, limit, offset }), signal });
  return data;
}

export async function getUser(id, signal) {
  const { data } = await http.get(`/users/${id}`, { signal });
  return data;
}

export async function changeRole(id, role) {
  const { data } = await http.patch(`/users/${id}/role`, { role });
  return data;
}

export async function deleteUser(id) {
  await http.delete(`/users/${id}`);
}
