import { http } from './http';

// Пустые параметры (ownerId: '') не отправляются на сервер.
function compact(params) {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== '' && value != null));
}

// Совместимость со старыми вызовами listContexts(signal): сигнал отмены,
// переданный первым аргументом, трактуется как signal.
function normalizeArgs(params, signal) {
  if (typeof AbortSignal !== 'undefined' && params instanceof AbortSignal) {
    return [{}, params];
  }
  return [params ?? {}, signal];
}

export async function listContexts(params = {}, signal) {
  const [query, requestSignal] = normalizeArgs(params, signal);
  const { data } = await http.get('/contexts', { params: compact(query), signal: requestSignal });
  return data.items;
}

export async function listPublicContexts(params = {}, signal) {
  const { data } = await http.get('/contexts/public', { params: compact(params), signal });
  return data.items;
}

export async function getContext(id, signal) {
  const { data } = await http.get(`/contexts/${id}`, { signal });
  return data;
}

export async function createContext(data) {
  const { data: created } = await http.post('/contexts', data);
  return created;
}

export async function updateContext(id, patch) {
  const { data } = await http.patch(`/contexts/${id}`, patch);
  return data;
}

export async function deleteContext(id) {
  await http.delete(`/contexts/${id}`);
}
