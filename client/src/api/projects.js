import { http } from './http';

// Пустые параметры (status: '', ownerId: '') не отправляются на сервер.
function compact(params) {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== '' && value != null));
}

export async function listProjects({ ownerId, status, limit, offset } = {}, signal) {
  const { data } = await http.get('/projects', { params: compact({ ownerId, status, limit, offset }), signal });
  return data;
}

export async function createProject(payload) {
  const { data } = await http.post('/projects', payload);
  return data;
}

export async function getProject(id, signal) {
  const { data } = await http.get(`/projects/${id}`, { signal });
  return data;
}

// Частичное обновление проекта (PATCH): передаются только изменённые поля.
export async function updateProject(id, patch) {
  const { data } = await http.patch(`/projects/${id}`, patch);
  return data;
}

export async function deleteProject(id) {
  await http.delete(`/projects/${id}`);
}
