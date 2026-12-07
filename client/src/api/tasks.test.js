import { beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

vi.mock('./http', () => ({ http: mocks.http }));

import { createTask, deleteTask, getTask, listTasks, patchTask, replaceTask } from './tasks';

const PAGE = {
  items: [{ id: 1, title: 'Первая', notes: '', status: 'inbox', dueDate: null, contextId: 3, projectId: 7, waitingFor: null }],
  total: 1,
  limit: 20,
  offset: 0,
};

beforeEach(() => {
  mocks.http.get.mockReset();
  mocks.http.post.mockReset();
  mocks.http.put.mockReset();
  mocks.http.patch.mockReset();
  mocks.http.delete.mockReset();
});

test('listTasks запрашивает GET /tasks со всеми фильтрами и возвращает страницу', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  const controller = new AbortController();
  const page = await listTasks({ q: 'переезд', status: 'next', contextId: 3, projectId: 7, limit: 20, offset: 20 }, controller.signal);
  expect(page).toEqual(PAGE);
  expect(mocks.http.get).toHaveBeenCalledWith('/tasks', {
    params: { q: 'переезд', status: 'next', contextId: 3, projectId: 7, limit: 20, offset: 20 },
    signal: controller.signal,
  });
});

test('listTasks отбрасывает пустые фильтры', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE });
  await listTasks({ q: '', status: '', contextId: '', projectId: '', limit: 20, offset: 0 });
  expect(mocks.http.get).toHaveBeenCalledWith('/tasks', { params: { limit: 20, offset: 0 }, signal: undefined });
});

test('createTask отправляет POST /tasks с телом задачи', async () => {
  mocks.http.post.mockResolvedValueOnce({ data: { id: 2, title: 'Новая', status: 'inbox', projectId: 7, waitingFor: 'Ивана' } });
  const created = await createTask({ title: 'Новая', projectId: 7, waitingFor: 'Ивана' });
  expect(created.id).toBe(2);
  expect(mocks.http.post).toHaveBeenCalledWith('/tasks', { title: 'Новая', projectId: 7, waitingFor: 'Ивана' });
});

test('getTask запрашивает GET /tasks/:id', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: PAGE.items[0] });
  const task = await getTask(1);
  expect(task).toEqual(PAGE.items[0]);
  expect(mocks.http.get).toHaveBeenCalledWith('/tasks/1', { signal: undefined });
});

test('replaceTask отправляет PUT /tasks/:id', async () => {
  mocks.http.put.mockResolvedValueOnce({ data: { id: 1, title: 'Заменённая' } });
  const saved = await replaceTask(1, { title: 'Заменённая' });
  expect(saved.title).toBe('Заменённая');
  expect(mocks.http.put).toHaveBeenCalledWith('/tasks/1', { title: 'Заменённая' });
});

test('patchTask отправляет PATCH /tasks/:id с изменениями', async () => {
  mocks.http.patch.mockResolvedValueOnce({ data: { id: 1, status: 'waiting', waitingFor: 'Ивана' } });
  const saved = await patchTask(1, { status: 'waiting', waitingFor: 'Ивана' });
  expect(saved.status).toBe('waiting');
  expect(mocks.http.patch).toHaveBeenCalledWith('/tasks/1', { status: 'waiting', waitingFor: 'Ивана' });
});

test('deleteTask отправляет DELETE /tasks/:id и ничего не возвращает', async () => {
  mocks.http.delete.mockResolvedValueOnce({ data: undefined });
  await expect(deleteTask(1)).resolves.toBeUndefined();
  expect(mocks.http.delete).toHaveBeenCalledWith('/tasks/1');
});
