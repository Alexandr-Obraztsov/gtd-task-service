import { beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

vi.mock('./http', () => ({ http: mocks.http }));

import { listUsers, getUser, changeRole, deleteUser } from './users';

const PAGE = { items: [{ id: 2, email: 'mod@gtd.local', role: 'moderator' }], total: 1, limit: 20, offset: 0 };

beforeEach(() => {
  mocks.http.get.mockReset();
  mocks.http.post.mockReset();
  mocks.http.patch.mockReset();
  mocks.http.delete.mockReset();
});

test('listUsers запрашивает GET /users с параметрами и возвращает страницу', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  const controller = new AbortController();
  const page = await listUsers({ role: 'user', limit: 10, offset: 20 }, controller.signal);
  expect(page).toEqual(PAGE);
  expect(mocks.http.get).toHaveBeenCalledTimes(1);
  expect(mocks.http.get).toHaveBeenCalledWith('/users', {
    params: { role: 'user', limit: 10, offset: 20 },
    signal: controller.signal,
  });
});

test('listUsers отбрасывает пустые параметры', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  await listUsers({ role: '', limit: 20, offset: undefined });
  expect(mocks.http.get).toHaveBeenCalledWith('/users', { params: { limit: 20 }, signal: undefined });
});

test('getUser запрашивает GET /users/:id', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE.items[0] });
  const user = await getUser(2);
  expect(user).toEqual(PAGE.items[0]);
  expect(mocks.http.get).toHaveBeenCalledWith('/users/2', { signal: undefined });
});

test('changeRole отправляет PATCH /users/:id/role с новой ролью', async () => {
  mocks.http.patch.mockResolvedValueOnce({ data: { id: 2, email: 'mod@gtd.local', role: 'admin' } });
  const user = await changeRole(2, 'admin');
  expect(user.role).toBe('admin');
  expect(mocks.http.patch).toHaveBeenCalledWith('/users/2/role', { role: 'admin' });
});

test('deleteUser отправляет DELETE /users/:id и ничего не возвращает', async () => {
  mocks.http.delete.mockResolvedValueOnce({ data: undefined });
  await expect(deleteUser(2)).resolves.toBeUndefined();
  expect(mocks.http.delete).toHaveBeenCalledWith('/users/2');
});
