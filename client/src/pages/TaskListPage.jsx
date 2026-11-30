import { Profiler, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { listContexts } from '../api/contexts';
import { listProjects } from '../api/projects';
import { isCancelled } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { TaskFilters } from '../components/TaskFilters';
import { TaskItem } from '../components/TaskItem';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useTasksList } from '../hooks/useTasksList';
import { DEBOUNCE_MS, flags } from '../perf/flags';
import { onProfilerRender } from '../perf/stats';

const PAGE_SIZE = 20;

export default function TaskListPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Фильтры живут в параметрах URL: пресеты навигации (?status=next), ссылки
  // из строк списка (?contextId=) и кнопка «назад» работают без лишнего состояния.
  // В URL всё — строки: идентификаторы переводятся в числа для запроса к API.
  const status = searchParams.get('status') ?? '';
  const contextIdParam = searchParams.get('contextId') ?? '';
  const projectIdParam = searchParams.get('projectId') ?? '';
  const q = searchParams.get('q') ?? '';
  const page = Math.max(0, Number.parseInt(searchParams.get('page') ?? '', 10) || 0);
  const contextId = contextIdParam ? Number(contextIdParam) : null;
  const projectId = projectIdParam ? Number(projectIdParam) : null;

  const [searchInput, setSearchInput] = useState(q);
  const [draft, setDraft] = useState('');
  const [contexts, setContexts] = useState([]);
  const [contextsFailed, setContextsFailed] = useState(false);
  const [contextsKey, setContextsKey] = useState(0);
  const [projects, setProjects] = useState([]);
  const [projectsFailed, setProjectsFailed] = useState(false);
  const [projectsKey, setProjectsKey] = useState(0);

  // Debounce: запрос уходит, когда пользователь 400 мс не печатает, а не на каждый символ.
  const debouncedSearch = useDebouncedValue(searchInput.trim(), DEBOUNCE_MS);
  const effectiveQ = flags.debounce ? debouncedSearch : searchInput.trim();

  // URL-строка поиска изменилась извне (переход по ссылке, «назад») — синхронизируем поле.
  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  // Запись фильтра в URL; любой фильтр, кроме страницы, сбрасывает пагинацию.
  const setFilter = useCallback(
    (key, value) => {
      const next = new URLSearchParams(searchParams);
      if (value) next.set(key, value);
      else next.delete(key);
      next.delete('page');
      setSearchParams(next, { replace: true }); // фильтры не засоряют историю навигации
    },
    [searchParams, setSearchParams],
  );

  // Отложенный поиск доехал до значения, отличного от URL, — записываем его туда.
  useEffect(() => {
    if (effectiveQ !== q) setFilter('q', effectiveQ);
  }, [effectiveQ, q, setFilter]);

  const { items, total, loading, error, mutationError, inboxNotice, reload, create, remove, toggleDone, dismissMutationError } =
    useTasksList({ q: effectiveQ, status, contextId, projectId, limit: PAGE_SIZE, offset: page * PAGE_SIZE });

  useEffect(() => {
    const controller = new AbortController();
    listContexts(controller.signal)
      .then((list) => {
        setContexts(list);
        setContextsFailed(false);
      })
      .catch((loadError) => {
        if (!isCancelled(loadError)) setContextsFailed(true); // список задач работает и без имён контекстов
      });
    return () => controller.abort();
  }, [contextsKey]);

  useEffect(() => {
    const controller = new AbortController();
    listProjects({ limit: 100 }, controller.signal)
      .then((result) => {
        setProjects(result.items);
        setProjectsFailed(false);
      })
      .catch((loadError) => {
        if (!isCancelled(loadError)) setProjectsFailed(true); // список задач работает и без имён проектов
      });
    return () => controller.abort();
  }, [projectsKey]);

  // После удаления последней задачи на текущей странице возвращаемся на предыдущую,
  // чтобы вместо списка не остаться на пустой «Ничего не найдено».
  useEffect(() => {
    if (!loading && items.length === 0 && page > 0) {
      const next = new URLSearchParams(searchParams);
      next.delete('page');
      setSearchParams(next, { replace: true });
    }
  }, [loading, items.length, page, searchParams, setSearchParams]);

  const contextNames = useMemo(
    () => Object.fromEntries(contexts.map((context) => [context.id, context.name])),
    [contexts],
  );
  const projectNames = useMemo(
    () => Object.fromEntries(projects.map((project) => [project.id, project.name])),
    [projects],
  );

  const handleCreate = useCallback(
    async (event) => {
      event.preventDefault();
      const title = draft.trim();
      if (!title) return;
      const created = await create(title);
      if (created) setDraft(''); // черновик пропадает только после успешного ответа
    },
    [create, draft],
  );

  const canDelete = user.role === 'admin';
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(q || status || contextId || projectId);

  function goToPage(nextPage) {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 0) next.set('page', String(nextPage));
    else next.delete('page');
    setSearchParams(next, { replace: true });
  }

  let body;
  if (error) {
    body = <ErrorMessage error={error} onRetry={reload} />;
  } else if (loading && items.length === 0) {
    body = <Spinner label="Загружаем задачи…" />;
  } else if (items.length === 0) {
    body = filtered ? (
      <EmptyState title="Ничего не найдено" hint="Измените строку поиска или сбросьте фильтр статуса." />
    ) : (
      <EmptyState title="Задач пока нет" hint="Добавьте первую задачу в форме выше или создайте подробную задачу.">
        <Link className="btn btn-primary" to="/tasks/new" data-testid="tasks-empty-create">
          Создать задачу
        </Link>
      </EmptyState>
    );
  } else {
    body = (
      <Profiler id="TaskList" onRender={onProfilerRender}>
        <ul className={`task-list${loading ? ' is-refreshing' : ''}`} aria-busy={loading}>
          {items.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              contextName={contextNames[task.contextId]}
              projectName={projectNames[task.projectId]}
              canDelete={canDelete}
              onToggle={toggleDone}
              onRemove={remove}
            />
          ))}
        </ul>
      </Profiler>
    );
  }

  return (
    <section>
      <div className="page-head">
        <h1>Задачи</h1>
        <Link className="btn btn-primary" to="/tasks/new" data-testid="tasks-new-task-link">
          Новая задача
        </Link>
      </div>

      <form className="quick-add" onSubmit={handleCreate} data-testid="tasks-quick-add-form">
        <input
          type="text"
          value={draft}
          maxLength={200}
          placeholder="Быстро добавить во входящие…"
          aria-label="Название новой задачи"
          onChange={(event) => setDraft(event.target.value)}
          data-testid="tasks-quick-add-input"
        />
        <button type="submit" className="btn btn-primary" disabled={!draft.trim()} data-testid="tasks-quick-add-submit">
          Добавить
        </button>
      </form>

      {inboxNotice && (
        <div className="state state-info" role="status" data-testid="tasks-inbox-notice">
          <span>Задача добавлена во входящие</span>{' '}
          <Link to="/inbox" data-testid="tasks-inbox-notice-link">
            Открыть входящие
          </Link>
        </div>
      )}

      {contextsFailed && (
        <div className="state state-error" role="alert" data-testid="tasks-contexts-error">
          <span>Не удалось загрузить контексты.</span>{' '}
          <button type="button" className="btn btn-small" onClick={() => setContextsKey((key) => key + 1)} data-testid="tasks-contexts-retry">
            Повторить
          </button>
        </div>
      )}

      {projectsFailed && (
        <div className="state state-error" role="alert" data-testid="tasks-projects-error">
          <span>Не удалось загрузить проекты.</span>{' '}
          <button type="button" className="btn btn-small" onClick={() => setProjectsKey((key) => key + 1)} data-testid="tasks-projects-retry">
            Повторить
          </button>
        </div>
      )}

      {mutationError && (
        <div className="state state-error" role="alert">
          <span>{mutationError.message}</span>
          <button type="button" className="btn btn-small" onClick={dismissMutationError} data-testid="tasks-mutation-error-dismiss">
            Закрыть
          </button>
        </div>
      )}

      <TaskFilters
        search={searchInput}
        status={status}
        contextId={contextIdParam}
        projectId={projectIdParam}
        contexts={contexts}
        projects={projects}
        onSearch={(value) => setSearchInput(value)}
        onStatus={(value) => setFilter('status', value)}
        onContext={(value) => setFilter('contextId', value)}
        onProject={(value) => setFilter('projectId', value)}
      >
        <span className="total">Всего: {total}</span>
      </TaskFilters>

      {body}

      {!error && total > PAGE_SIZE && (
        <div className="pager">
          <button type="button" className="btn" disabled={page === 0} onClick={() => goToPage(page - 1)} data-testid="tasks-pager-prev">
            Назад
          </button>
          <span>
            Страница {page + 1} из {pages}
          </span>
          <button type="button" className="btn" disabled={page + 1 >= pages} onClick={() => goToPage(page + 1)} data-testid="tasks-pager-next">
            Вперёд
          </button>
        </div>
      )}
    </section>
  );
}
