import { beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

vi.mock('./http', () => ({ http: mocks.http }));

import { listProjects, createProject, getProject, updateProject, deleteProject } from './projects';

const PAGE = {
  items: [{ id: 1, name: 'Переезд', status: 'active', stats: { total: 3, done: 1, active: 2, nextActionId: 7, nextActionTitle: 'Заказать машину' } }],
  total: 1,
  limit: 20,
  offset: 0,
};

beforeEach(() => {
  mocks.http.get.mockReset();
  mocks.http.post.mockReset();
  mocks.http.patch.mockReset();
  mocks.http.delete.mockReset();
});

test('listProjects запрашивает GET /projects с параметрами и возвращает страницу', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  const controller = new AbortController();
  const page = await listProjects({ ownerId: 4, status: 'active', limit: 10, offset: 0 }, controller.signal);
  expect(page).toEqual(PAGE);
  expect(mocks.http.get).toHaveBeenCalledTimes(1);
  expect(mocks.http.get).toHaveBeenCalledWith('/projects', {
    params: { ownerId: 4, status: 'active', limit: 10, offset: 0 },
    signal: controller.signal,
  });
});

test('listProjects отбрасывает пустые параметры', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  await listProjects({ ownerId: '', status: '', limit: 20, offset: undefined });
  expect(mocks.http.get).toHaveBeenCalledWith('/projects', { params: { limit: 20 }, signal: undefined });
});

test('createProject отправляет POST /projects с телом', async () => {
  mocks.http.post.mockResolvedValueOnce({ data: { id: 2, name: 'Ремонт', stats: PAGE.items[0].stats } });
  const created = await createProject({ name: 'Ремонт', description: 'Кухня', status: 'active' });
  expect(created.id).toBe(2);
  expect(mocks.http.post).toHaveBeenCalledWith('/projects', { name: 'Ремонт', description: 'Кухня', status: 'active' });
});

test('getProject запрашивает GET /projects/:id', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE.items[0] });
  const project = await getProject(1);
  expect(project).toEqual(PAGE.items[0]);
  expect(mocks.http.get).toHaveBeenCalledWith('/projects/1', { signal: undefined });
});

test('updateProject отправляет PATCH /projects/:id с патчем', async () => {
  mocks.http.patch.mockResolvedValueOnce({ data: { ...PAGE.items[0], status: 'done' } });
  const updated = await updateProject(1, { status: 'done' });
  expect(updated.status).toBe('done');
  expect(mocks.http.patch).toHaveBeenCalledWith('/projects/1', { status: 'done' });
});

test('deleteProject отправляет DELETE /projects/:id и ничего не возвращает', async () => {
  mocks.http.delete.mockResolvedValueOnce({ data: undefined });
  await expect(deleteProject(1)).resolves.toBeUndefined();
  expect(mocks.http.delete).toHaveBeenCalledWith('/projects/1');
});
