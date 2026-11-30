import { beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

vi.mock('./http', () => ({ http: mocks.http }));

import { listContexts, listPublicContexts, getContext, createContext, updateContext, deleteContext } from './contexts';

const PAGE = { items: [{ id: 1, name: '@дом', isPublic: false }], total: 1, limit: 100, offset: 0 };

beforeEach(() => {
  mocks.http.get.mockReset();
  mocks.http.post.mockReset();
  mocks.http.patch.mockReset();
  mocks.http.delete.mockReset();
});

test('listContexts запрашивает GET /contexts с параметрами и возвращает items', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  const controller = new AbortController();
  const items = await listContexts({ ownerId: 2, limit: 50 }, controller.signal);
  expect(items).toEqual(PAGE.items);
  expect(mocks.http.get).toHaveBeenCalledTimes(1);
  expect(mocks.http.get).toHaveBeenCalledWith('/contexts', { params: { ownerId: 2, limit: 50 }, signal: controller.signal });
});

test('listContexts отбрасывает пустые параметры и совместим со старым вызовом listContexts(signal)', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  const controller = new AbortController();
  await listContexts(controller.signal);
  expect(mocks.http.get).toHaveBeenCalledWith('/contexts', { params: {}, signal: controller.signal });
});

test('listPublicContexts запрашивает GET /contexts/public', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: { items: [{ id: 5, name: '@офис', isPublic: true }] } });
  const items = await listPublicContexts({ limit: 20, offset: 0 });
  expect(items).toEqual([{ id: 5, name: '@офис', isPublic: true }]);
  expect(mocks.http.get).toHaveBeenCalledWith('/contexts/public', { params: { limit: 20, offset: 0 }, signal: undefined });
});

test('getContext запрашивает GET /contexts/:id', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: { id: 3, name: '@дом' } });
  const context = await getContext(3);
  expect(context).toEqual({ id: 3, name: '@дом' });
  expect(mocks.http.get).toHaveBeenCalledWith('/contexts/3', { signal: undefined });
});

test('createContext отправляет POST /contexts с телом', async () => {
  mocks.http.post.mockResolvedValueOnce({ data: { id: 6, name: '@офис' } });
  const created = await createContext({ name: '@офис', isPublic: true });
  expect(created).toEqual({ id: 6, name: '@офис' });
  expect(mocks.http.post).toHaveBeenCalledWith('/contexts', { name: '@офис', isPublic: true });
});

test('updateContext отправляет PATCH /contexts/:id с патчем', async () => {
  mocks.http.patch.mockResolvedValueOnce({ data: { id: 3, name: '@дача' } });
  const updated = await updateContext(3, { name: '@дача' });
  expect(updated).toEqual({ id: 3, name: '@дача' });
  expect(mocks.http.patch).toHaveBeenCalledWith('/contexts/3', { name: '@дача' });
});

test('deleteContext отправляет DELETE /contexts/:id и ничего не возвращает', async () => {
  mocks.http.delete.mockResolvedValueOnce({ data: undefined });
  await expect(deleteContext(3)).resolves.toBeUndefined();
  expect(mocks.http.delete).toHaveBeenCalledWith('/contexts/3');
});
