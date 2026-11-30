import { act, renderHook, waitFor } from '@testing-library/react';
import { CanceledError } from 'axios';
import { afterEach, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listTasks: vi.fn(),
  patchTask: vi.fn(),
  deleteTask: vi.fn(),
}));

vi.mock('../api/tasks', () => ({ listTasks: mocks.listTasks, patchTask: mocks.patchTask, deleteTask: mocks.deleteTask }));

import { useInbox } from './useInbox';

const PAGE = {
  items: [
    { id: 1, title: 'Первая', notes: '', status: 'inbox', dueDate: null, contextId: null, projectId: null },
    { id: 2, title: 'Вторая', notes: '', status: 'inbox', dueDate: null, contextId: null, projectId: null },
  ],
  total: 2,
};

const QUERY = { limit: 20, offset: 0 };

// Хук под конкретные флаги: flags читаются из URL при загрузке модуля.
async function loadHookWithSearch(search) {
  vi.resetModules();
  window.history.replaceState(null, '', search);
  const mod = await import('./useInbox');
  return mod.useInbox;
}

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  mocks.listTasks.mockReset().mockResolvedValue(PAGE);
  mocks.patchTask.mockReset().mockImplementation((id, changes) => Promise.resolve({ ...PAGE.items.find((task) => task.id === id), ...changes }));
  mocks.deleteTask.mockReset().mockResolvedValue();
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

test('загрузка входящих: GET /tasks со статусом inbox, список получен', async () => {
  const { result } = renderHook(() => useInbox(QUERY));
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.items).toHaveLength(2);
  expect(result.current.total).toBe(2);
  expect(result.current.error).toBeNull();
  expect(mocks.listTasks).toHaveBeenCalledWith({ status: 'inbox', limit: 20, offset: 0 }, expect.anything());
});

test('offset пагинации передаётся в запрос', async () => {
  renderHook(() => useInbox({ limit: 20, offset: 20 }));
  await waitFor(() => expect(mocks.listTasks).toHaveBeenCalledWith({ status: 'inbox', limit: 20, offset: 20 }, expect.anything()));
});

test('ошибка загрузки приводится к единому виду', async () => {
  mocks.listTasks.mockRejectedValueOnce(new Error('сеть недоступна'));
  const { result } = renderHook(() => useInbox(QUERY));
  await waitFor(() => expect(result.current.error).not.toBeNull());
  expect(result.current.error).toMatchObject({ code: 'NETWORK_ERROR', message: 'Нет связи с сервером. Проверьте подключение.' });
  expect(result.current.loading).toBe(false);
});

test('отменённый запрос не устанавливает ошибку', async () => {
  mocks.listTasks.mockRejectedValueOnce(new CanceledError());
  const { result } = renderHook(() => useInbox(QUERY));
  await act(async () => {});
  expect(result.current.error).toBeNull();
  expect(result.current.loading).toBe(true);
});

test('reload перезапрашивает список', async () => {
  const { result } = renderHook(() => useInbox(QUERY));
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => {
    result.current.reload();
  });
  await waitFor(() => expect(mocks.listTasks).toHaveBeenCalledTimes(2));
});

describe('разбор входящих: оптимистичное удаление с откатом', () => {
  test('process: PATCH с изменениями, задача исчезает из списка сразу и не возвращается', async () => {
    const { result } = renderHook(() => useInbox(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.process(1, { status: 'next' });
    });
    expect(result.current.items.map((task) => task.id)).toEqual([2]); // убрана сразу
    expect(result.current.total).toBe(1);
    await waitFor(() => expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'next' }));
    await act(async () => {});
    expect(result.current.items.map((task) => task.id)).toEqual([2]); // после ответа не вернулась
    expect(result.current.mutationError).toBeNull();
  });

  test('process при ошибке: задача возвращается на своё место, показан mutationError', async () => {
    mocks.patchTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    const { result } = renderHook(() => useInbox(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.process(1, { status: 'waiting', waitingFor: 'Ивана' });
    });
    expect(result.current.items.map((task) => task.id)).toEqual([2]); // оптимистичное удаление
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]); // восстановлена в начале списка
    expect(result.current.items[0].status).toBe('inbox');
    expect(result.current.mutationError.message).toBe('Нет связи с сервером. Проверьте подключение.');
  });

  test('process передает projectId и contextId как есть', async () => {
    const { result } = renderHook(() => useInbox(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.process(2, { projectId: 7 });
    });
    await act(async () => {
      await result.current.process(1, { contextId: 3 });
    });
    expect(mocks.patchTask).toHaveBeenNthCalledWith(1, 2, { projectId: 7 });
    expect(mocks.patchTask).toHaveBeenNthCalledWith(2, 1, { contextId: 3 });
  });

  test('remove: DELETE после подтверждения, задача исчезает, при ошибке возвращается', async () => {
    const { result } = renderHook(() => useInbox(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.remove(1);
    });
    await waitFor(() => expect(mocks.deleteTask).toHaveBeenCalledWith(1));
    await waitFor(() => expect(result.current.total).toBe(1));
    expect(result.current.items.map((task) => task.id)).toEqual([2]);

    mocks.deleteTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    act(() => {
      result.current.remove(2);
    });
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());
    expect(result.current.items.map((task) => task.id)).toEqual([2]); // задача 2 восстановлена (задача 1 удалена успешно)
    expect(result.current.total).toBe(1);
  });

  test('process несуществующей задачи не делает запрос', async () => {
    const { result } = renderHook(() => useInbox(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.process(99, { status: 'next' });
    });
    expect(mocks.patchTask).not.toHaveBeenCalled();
    expect(result.current.mutationError).toBeNull();
  });

  test('dismissMutationError прячет баннер', async () => {
    mocks.patchTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    const { result } = renderHook(() => useInbox(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.process(1, { status: 'next' });
    });
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());
    act(() => {
      result.current.dismissMutationError();
    });
    expect(result.current.mutationError).toBeNull();
  });
});

describe('неоптимистичный режим (?optimistic=0)', () => {
  test('process: задача убирается только после ответа, при ошибке список не меняется', async () => {
    const useInboxNoOptimistic = await loadHookWithSearch('/tasks?optimistic=0');
    let deferred;
    mocks.patchTask.mockImplementationOnce(() => new Promise((resolve) => (deferred = resolve)));
    const { result } = renderHook(() => useInboxNoOptimistic(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.process(1, { status: 'next' });
    });
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]); // ждём ответа
    await act(async () => {
      deferred({ ...PAGE.items[0], status: 'next' });
    });
    expect(result.current.items.map((task) => task.id)).toEqual([2]);

    mocks.patchTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    await act(async () => {
      await result.current.process(2, { status: 'next' });
    });
    expect(result.current.items.map((task) => task.id)).toEqual([2]); // ошибка — осталась
    expect(result.current.mutationError).not.toBeNull();
  });
});
