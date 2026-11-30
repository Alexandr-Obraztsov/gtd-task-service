import { act, renderHook, waitFor } from '@testing-library/react';
import { CanceledError } from 'axios';
import { afterEach, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listTasks: vi.fn(),
  createTask: vi.fn(),
  deleteTask: vi.fn(),
  patchTask: vi.fn(),
}));

vi.mock('../api/tasks', () => ({ listTasks: mocks.listTasks, createTask: mocks.createTask, deleteTask: mocks.deleteTask, patchTask: mocks.patchTask }));

import { useTasksList } from './useTasksList';

const PAGE = { items: [{ id: 1, title: 'Первая', notes: '', status: 'inbox', dueDate: null, contextId: null }, { id: 2, title: 'Вторая', notes: '', status: 'next', dueDate: null, contextId: null }], total: 2 };
const SAVED = { id: 9, title: 'Новая', notes: '', status: 'inbox', dueDate: null, contextId: null };

const QUERY = { q: '', status: '', limit: 20, offset: 0 };

// Хук под конкретные флаги: flags читаются из URL при загрузке модуля.
async function loadHookWithSearch(search) {
  vi.resetModules();
  window.history.replaceState(null, '', search);
  const mod = await import('./useTasksList');
  return mod.useTasksList;
}

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  mocks.listTasks.mockReset().mockResolvedValue(PAGE);
  mocks.createTask.mockReset().mockResolvedValue(SAVED);
  mocks.deleteTask.mockReset().mockResolvedValue();
  mocks.patchTask.mockReset().mockImplementation((id, changes) => Promise.resolve({ ...PAGE.items.find((task) => task.id === id), ...changes }));
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

test('загрузка страницы: список получен, loading снят', async () => {
  const { result } = renderHook(() => useTasksList(QUERY));
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.items).toHaveLength(2);
  expect(result.current.total).toBe(2);
  expect(result.current.error).toBeNull();
  expect(mocks.listTasks).toHaveBeenCalledWith(QUERY, expect.anything());
});

test('ошибка загрузки приводится к единому виду', async () => {
  mocks.listTasks.mockRejectedValueOnce(new Error('сеть недоступна'));
  const { result } = renderHook(() => useTasksList(QUERY));
  await waitFor(() => expect(result.current.error).not.toBeNull());
  expect(result.current.error).toMatchObject({ code: 'NETWORK_ERROR', message: 'Нет связи с сервером. Проверьте подключение.' });
  expect(result.current.loading).toBe(false);
});

test('отменённый запрос не устанавливает ошибку', async () => {
  mocks.listTasks.mockRejectedValueOnce(new CanceledError());
  const { result } = renderHook(() => useTasksList(QUERY));
  await act(async () => {});
  expect(result.current.error).toBeNull();
  expect(result.current.loading).toBe(true); // остаётся в состоянии загрузки, «проигравший» ответ игнорируется
});

test('reload перезапрашивает список', async () => {
  const { result } = renderHook(() => useTasksList(QUERY));
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => {
    result.current.reload();
  });
  await waitFor(() => expect(mocks.listTasks).toHaveBeenCalledTimes(2));
});

describe('оптимистичные мутации (flags.optimistic включён по умолчанию)', () => {
  test('create: черновик виден сразу, после ответа заменён сохранённой задачей', async () => {
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.create('Новая');
    });
    expect(result.current.items[0]).toMatchObject({ id: 'tmp-1', title: 'Новая', pending: true });
    expect(result.current.total).toBe(3);
    await waitFor(() => expect(result.current.items[0].id).toBe(9));
    expect(result.current.items[0].pending).toBeFalsy(); // черновик заменён сохранённой задачей
    expect(mocks.createTask).toHaveBeenCalledWith({ title: 'Новая' });
  });

  test('create при ошибке: черновик удалён, показана mutationError', async () => {
    mocks.createTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.create('Новая');
    });
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]); // черновика нет
    expect(result.current.total).toBe(2);
    expect(result.current.mutationError.message).toBe('Нет связи с сервером. Проверьте подключение.');
  });

  test('remove: задача исчезает сразу, при ошибке возвращается на своё место', async () => {
    mocks.deleteTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.remove(1);
    });
    expect(result.current.items.map((task) => task.id)).toEqual([2]); // оптимистичное удаление
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]); // восстановлена на исходном индексе
  });

  test('remove при успехе: задача удалена и не возвращается', async () => {
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.remove(1);
    });
    await waitFor(() => expect(result.current.total).toBe(1));
    expect(result.current.items.map((task) => task.id)).toEqual([2]);
  });

  test('toggleDone: inbox -> done при успехе сохраняется ответом сервера', async () => {
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.toggleDone(1);
    });
    expect(result.current.items[0].status).toBe('done'); // оптимистичная смена
    await waitFor(() => expect(result.current.items[0]).toMatchObject({ id: 1, status: 'done' }));
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'done' });
  });

  test('toggleDone: done -> inbox, при ошибке статус откатывается', async () => {
    const donePage = { items: [{ ...PAGE.items[0], status: 'done' }, PAGE.items[1]], total: 2 };
    mocks.listTasks.mockReset().mockResolvedValue(donePage);
    mocks.patchTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.toggleDone(1);
    });
    expect(result.current.items[0].status).toBe('inbox'); // оптимистичная смена
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());
    expect(result.current.items[0].status).toBe('done'); // откат к исходному
  });

  test('dismissMutationError прячет баннер', async () => {
    mocks.createTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.create('Новая');
    });
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());
    act(() => {
      result.current.dismissMutationError();
    });
    expect(result.current.mutationError).toBeNull();
  });

  test('create возвращает true при успехе и false при ошибке', async () => {
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let outcome;
    await act(async () => {
      outcome = await result.current.create('Новая');
    });
    expect(outcome).toBe(true);
    mocks.createTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    await act(async () => {
      outcome = await result.current.create('Ещё одна');
    });
    expect(outcome).toBe(false);
  });

  test('toggleDone: done -> previousStatus восстанавливает прежний статус из поля сервера', async () => {
    const donePage = { items: [{ ...PAGE.items[0], status: 'done', previousStatus: 'next' }, PAGE.items[1]], total: 2 };
    mocks.listTasks.mockReset().mockResolvedValue(donePage);
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.toggleDone(1);
    });
    expect(result.current.items[0].status).toBe('next'); // оптимистичная смена на прежний статус
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'next' });
    await waitFor(() => expect(result.current.items[0]).toMatchObject({ id: 1, status: 'next' }));
  });

  test('toggleDone: done без previousStatus возвращается в inbox', async () => {
    const donePage = { items: [{ ...PAGE.items[0], status: 'done' }, PAGE.items[1]], total: 2 };
    mocks.listTasks.mockReset().mockResolvedValue(donePage);
    const { result } = renderHook(() => useTasksList(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.toggleDone(1);
    });
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'inbox' });
    await waitFor(() => expect(result.current.items[0]).toMatchObject({ id: 1, status: 'inbox' }));
  });
});

describe('создание при активных фильтрах', () => {
  test('фильтр статуса (не inbox): задача не вставляется в список, показана заметка о входящих', async () => {
    const { result } = renderHook(() => useTasksList({ ...QUERY, status: 'next' }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.create('Новая');
    });
    await waitFor(() => expect(result.current.inboxNotice).toBe('Задача добавлена во входящие'));
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]); // в отфильтрованный список не попала
    expect(result.current.total).toBe(2);
    expect(mocks.createTask).toHaveBeenCalledWith({ title: 'Новая' }); // но на сервере создана
  });

  test('фильтр контекста передаётся в запрос и подавляет вставку новой задачи', async () => {
    const { result } = renderHook(() => useTasksList({ ...QUERY, contextId: 3 }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.listTasks).toHaveBeenCalledWith(expect.objectContaining({ contextId: 3, status: '', offset: 0 }), expect.anything());
    act(() => {
      result.current.create('Новая');
    });
    await waitFor(() => expect(result.current.inboxNotice).toBe('Задача добавлена во входящие'));
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]);
  });

  test('фильтр проекта передаётся в запрос и подавляет вставку новой задачи', async () => {
    const { result } = renderHook(() => useTasksList({ ...QUERY, projectId: 7 }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.listTasks).toHaveBeenCalledWith(expect.objectContaining({ projectId: 7, status: '', offset: 0 }), expect.anything());
    act(() => {
      result.current.create('Новая');
    });
    await waitFor(() => expect(result.current.inboxNotice).toBe('Задача добавлена во входящие'));
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]);
  });

  test('активный поиск: задача не вставляется в список, показана заметка о входящих', async () => {
    const { result } = renderHook(() => useTasksList({ ...QUERY, q: 'вторая' }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.create('Новая');
    });
    await waitFor(() => expect(result.current.inboxNotice).toBe('Задача добавлена во входящие'));
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]);
    expect(mocks.createTask).toHaveBeenCalledWith({ title: 'Новая' });
  });

  test('фильтр inbox: задача вставляется как обычно, заметки нет', async () => {
    const { result } = renderHook(() => useTasksList({ ...QUERY, status: 'inbox' }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.create('Новая');
    });
    await waitFor(() => expect(result.current.items[0].id).toBe(9));
    expect(result.current.inboxNotice).toBeNull();
    expect(result.current.total).toBe(3);
  });

  test('фильтр с ошибкой создания: mutationError, заметки нет', async () => {
    mocks.createTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    const { result } = renderHook(() => useTasksList({ ...QUERY, status: 'next' }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.create('Новая');
    });
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());
    expect(result.current.inboxNotice).toBeNull();
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]);
  });
});

describe('неоптимистичный режим (?optimistic=0)', () => {
  test('create: задача появляется только после ответа', async () => {
    const useOptimisticOff = await loadHookWithSearch('/tasks?optimistic=0');
    let deferred;
    mocks.createTask.mockImplementationOnce(() => new Promise((resolve) => (deferred = resolve)));
    const { result } = renderHook(() => useOptimisticOff(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.create('Новая');
    });
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]); // черновика нет до ответа
    await act(async () => {
      deferred(SAVED);
    });
    expect(result.current.items.map((task) => task.id)).toEqual([9, 1, 2]);
  });

  test('create при ошибке: список не меняется, показана mutationError', async () => {
    const useOptimisticOff = await loadHookWithSearch('/tasks?optimistic=0');
    mocks.createTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    const { result } = renderHook(() => useOptimisticOff(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.create('Новая');
    });
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]);
  });

  test('remove: задача удаляется после ответа, при ошибке список не меняется', async () => {
    const useOptimisticOff = await loadHookWithSearch('/tasks?optimistic=0');
    mocks.deleteTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    const { result } = renderHook(() => useOptimisticOff(QUERY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.remove(1);
    });
    expect(result.current.items.map((task) => task.id)).toEqual([1, 2]); // ошибка — список на месте
    expect(result.current.mutationError).not.toBeNull();

    await act(async () => {
      await result.current.remove(1); // второй вызов — успех
    });
    expect(result.current.items.map((task) => task.id)).toEqual([2]);
  });
});
