import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import * as tasksApi from '../api/tasks';
import { isCancelled, normalizeError } from '../api/errors';
import { flags } from '../perf/flags';

// Событие после успешного разбора/удаления входящей: слушатели (например,
// счётчик входящих в шапке) перечитывают total без перезагрузки страницы.
export const INBOX_UPDATED_EVENT = 'inbox-updated';

const initialState = { items: [], total: 0, loading: true, error: null, mutationError: null };

function reducer(state, action) {
  switch (action.type) {
    case 'load':
      return { ...state, loading: true, error: null };
    case 'loaded':
      return { ...state, loading: false, items: action.page.items, total: action.page.total };
    case 'failed':
      return { ...state, loading: false, error: action.error };
    case 'remove':
      return { ...state, items: state.items.filter((task) => task.id !== action.id), total: state.total - 1 };
    case 'restore': {
      const items = [...state.items];
      items.splice(Math.min(action.index, items.length), 0, action.task);
      return { ...state, items, total: state.total + 1 };
    }
    case 'mutationFailed':
      return { ...state, mutationError: action.error };
    case 'dismissMutationError':
      return { ...state, mutationError: null };
    default:
      return state;
  }
}

/**
 * Загрузка страницы входящих (status=inbox) + разбор задач.
 * Любое действие разбора (PATCH: статус, waitingFor, dueDate, projectId,
 * contextId) или удаление оптимистично убирает задачу из списка сразу;
 * при ошибке она возвращается на своё место, ошибка показывается баннером.
 */
export function useInbox({ limit = 20, offset = 0 } = {}) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [reloadKey, setReloadKey] = useState(0);
  const itemsRef = useRef(state.items);
  itemsRef.current = state.items;
  const totalRef = useRef(state.total);
  totalRef.current = state.total;

  useEffect(() => {
    const controller = new AbortController();
    dispatch({ type: 'load' });
    tasksApi
      .listTasks({ status: 'inbox', limit, offset }, controller.signal)
      .then((page) => dispatch({ type: 'loaded', page }))
      .catch((error) => {
        if (!isCancelled(error)) {
          dispatch({ type: 'failed', error: normalizeError(error) });
        }
      });
    return () => controller.abort();
  }, [limit, offset, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const fail = useCallback((error) => dispatch({ type: 'mutationFailed', error: normalizeError(error) }), []);

  // Общая механика «убрать сейчас, вернуть при ошибке» для PATCH и DELETE.
  const detach = useCallback(
    async (id, act) => {
      const index = itemsRef.current.findIndex((task) => task.id === id);
      const task = itemsRef.current[index];
      if (!task) return;
      if (flags.optimistic) {
        dispatch({ type: 'remove', id });
        window.dispatchEvent(
          new CustomEvent(INBOX_UPDATED_EVENT, {
            detail: { total: Math.max(0, totalRef.current - 1), optimistic: true },
          }),
        );
      }
      try {
        await act();
        if (!flags.optimistic) dispatch({ type: 'remove', id });
        window.dispatchEvent(new CustomEvent(INBOX_UPDATED_EVENT));
      } catch (error) {
        if (flags.optimistic) {
          dispatch({ type: 'restore', index, task });
          window.dispatchEvent(new CustomEvent(INBOX_UPDATED_EVENT));
        }
        fail(error);
      }
    },
    [fail],
  );

  const process = useCallback((id, changes) => detach(id, () => tasksApi.patchTask(id, changes)), [detach]);
  const remove = useCallback((id) => detach(id, () => tasksApi.deleteTask(id)), [detach]);

  const dismissMutationError = useCallback(() => dispatch({ type: 'dismissMutationError' }), []);

  return { ...state, reload, process, remove, dismissMutationError };
}
