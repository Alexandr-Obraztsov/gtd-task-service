import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getProject, updateProject } from '../api/projects';
import { listTasks, patchTask } from '../api/tasks';
import { isCancelled, normalizeError } from '../api/errors';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { INBOX_UPDATED_EVENT } from '../hooks/useInbox';
import { PROJECT_STATUS_LABELS, STATUS_LABELS, formatDate } from '../utils/format';
import './ProjectsPage.css';

const PAGE_SIZE = 20;

export default function ProjectDetailsPage() {
  const { id } = useParams();

  // Проект и его задачи грузятся независимо: ошибка одного не ломает другое.
  const [project, setProject] = useState(null);
  const [projectLoading, setProjectLoading] = useState(true);
  const [projectError, setProjectError] = useState(null);
  const [projectKey, setProjectKey] = useState(0);
  const [projectPending, setProjectPending] = useState(false);
  const [projectActionError, setProjectActionError] = useState(null);

  const [tasks, setTasks] = useState([]);
  const [tasksTotal, setTasksTotal] = useState(0);
  const [tasksOffset, setTasksOffset] = useState(0);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [tasksError, setTasksError] = useState(null);
  const [tasksKey, setTasksKey] = useState(0);
  const [pendingTaskId, setPendingTaskId] = useState(null);
  const [taskActionError, setTaskActionError] = useState(null);

  // Смена проекта сбрасывает старые данные и страницу задач: пользователю
  // не показываются детали другого проекта, пока грузится новый.
  useEffect(() => {
    setProject(null);
    setProjectError(null);
  }, [id]);

  useEffect(() => {
    setTasks([]);
    setTasksError(null);
    setTasksOffset(0);
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    setProjectLoading(true);
    setProjectError(null);
    getProject(id, controller.signal)
      .then((data) => {
        setProject(data);
        setProjectLoading(false);
      })
      .catch((caught) => {
        if (!isCancelled(caught)) {
          setProjectError(normalizeError(caught));
          setProjectLoading(false);
        }
      });
    return () => controller.abort();
  }, [id, projectKey]);

  useEffect(() => {
    const controller = new AbortController();
    setTasksLoading(true);
    setTasksError(null);
    listTasks({ projectId: id, limit: PAGE_SIZE, offset: tasksOffset }, controller.signal)
      .then((page) => {
        setTasks(page.items);
        setTasksTotal(page.total);
        setTasksLoading(false);
      })
      .catch((caught) => {
        if (!isCancelled(caught)) {
          setTasksError(normalizeError(caught));
          setTasksLoading(false);
        }
      });
    return () => controller.abort();
  }, [id, tasksOffset, tasksKey]);

  function reloadProject() {
    setProjectKey((key) => key + 1);
  }

  function reloadTasks() {
    setTasksKey((key) => key + 1);
  }

  async function handleToggleStatus() {
    setProjectPending(true);
    setProjectActionError(null);
    try {
      // Ответ сервера уже со свежими stats — перезагрузка списка не нужна.
      const updated = await updateProject(id, { status: project.status === 'done' ? 'active' : 'done' });
      setProject(updated);
    } catch (caught) {
      setProjectActionError(normalizeError(caught));
    } finally {
      setProjectPending(false);
    }
  }

  async function handleTask(task, changes) {
    setPendingTaskId(task.id);
    setTaskActionError(null);
    try {
      await patchTask(task.id, changes);
      window.dispatchEvent(new CustomEvent(INBOX_UPDATED_EVENT));
      // Задача изменилась: обновляем и список, и статистику проекта.
      reloadTasks();
      reloadProject();
    } catch (caught) {
      setTaskActionError(normalizeError(caught));
    } finally {
      setPendingTaskId(null);
    }
  }

  function handleToggleTask(task) {
    // Снятие «готово» возвращает прежний статус (сервер хранит его в previousStatus).
    const nextStatus = task.status === 'done' ? task.previousStatus || 'inbox' : 'done';
    return handleTask(task, { status: nextStatus });
  }

  function handleRemoveTask(task) {
    return handleTask(task, { projectId: null }); // задача остаётся, но без проекта
  }

  const stats = project?.stats ?? { total: 0, done: 0, active: 0, nextActionId: null, nextActionTitle: null };
  const tasksFrom = tasksTotal === 0 ? 0 : tasksOffset + 1;
  const tasksTo = Math.min(tasksOffset + PAGE_SIZE, tasksTotal);
  // Индикаторы — только при первой загрузке: при перезагрузке после действия
  // старые данные остаются на экране (замечание ревьюера о «мигании»).
  const showProjectLoading = projectLoading && !project;
  const softProjectError = projectError && project;
  const showTasksLoading = tasksLoading && tasks.length === 0;
  const softTasksError = tasksError && tasks.length > 0;
  return (
    <section data-testid="project-details-root">
      {showProjectLoading ? (
        <div data-testid="project-details-loading">
          <Spinner label="Загрузка проекта…" />
        </div>
      ) : projectError && !project ? (
        <ErrorMessage error={projectError} onRetry={reloadProject} />
      ) : project ? (
        <>
          {softProjectError && <ErrorMessage error={projectError} onRetry={reloadProject} />}
          <div className="page-head page-head--entity">
            <h1>{project.name}</h1>
            <div className="project-head-actions">
              <Link to={`/projects/${project.id}/edit`} className="btn" data-testid="project-details-edit">
                Редактировать
              </Link>
              <button
                type="button"
                className="btn"
                disabled={projectPending}
                onClick={handleToggleStatus}
                data-testid="project-details-toggle-status"
              >
                {project.status === 'done' ? 'Возобновить' : 'Завершить'}
              </button>
            </div>
          </div>
          {projectActionError && <ErrorMessage error={projectActionError} />}

          <dl className="details">
            <dt>Статус</dt>
            <dd>
              <span className={`badge badge-project-${project.status}`} data-testid="project-details-status">
                {PROJECT_STATUS_LABELS[project.status] ?? project.status}
              </span>
            </dd>
            <dt>Описание</dt>
            <dd data-testid="project-details-description">{project.description || '—'}</dd>
            <dt>Создан</dt>
            <dd>{formatDate(project.createdAt)}</dd>
            {project.completedAt && (
              <>
                <dt>Завершён</dt>
                <dd>{formatDate(project.completedAt)}</dd>
              </>
            )}
          </dl>

          <h2>Прогресс</h2>
          <dl className="details" data-testid="project-details-stats">
            <dt>Всего задач</dt>
            <dd data-testid="project-details-stats-total">{stats.total}</dd>
            <dt>Выполнено</dt>
            <dd data-testid="project-details-stats-done">{stats.done}</dd>
            <dt>Осталось</dt>
            <dd data-testid="project-details-stats-active">{stats.active}</dd>
            <dt>Следующее действие</dt>
            <dd>
              {stats.nextActionId ? (
                <Link to={`/tasks/${stats.nextActionId}`} className="context" data-testid="project-details-next-action">
                  {stats.nextActionTitle}
                </Link>
              ) : (
                <span data-testid="project-details-no-next">Нет задач со статусом «Следующие»</span>
              )}
            </dd>
          </dl>

          <div className="page-head">
            <h2>Задачи проекта</h2>
            <Link to={`/tasks/new?projectId=${project.id}`} className="btn btn-primary" data-testid="project-details-add-task">
              Добавить задачу
            </Link>
          </div>
          {taskActionError && <ErrorMessage error={taskActionError} />}
          {softTasksError && <ErrorMessage error={tasksError} />}

          {showTasksLoading ? (
            <div data-testid="project-details-tasks-loading">
              <Spinner label="Загрузка задач…" />
            </div>
          ) : tasksError && tasks.length === 0 ? (
            <ErrorMessage error={tasksError} onRetry={reloadTasks} />
          ) : tasks.length === 0 ? (
            <div data-testid="project-details-tasks-empty">
              <EmptyState title="В проекте пока нет задач" hint="Добавьте первую задачу проекта." />
            </div>
          ) : (
            <>
              <ul
                className={`project-task-list${tasksLoading ? ' is-refreshing' : ''}`}
                data-testid="project-details-tasks-list"
              >
                {tasks.map((task) => (
                  <li key={task.id} className={`task-item${task.status === 'done' ? ' is-done' : ''}`}>
                    <div className="task-main">
                      <Link to={`/tasks/${task.id}`} className="task-title" data-testid="project-details-task-title">
                        {task.title}
                      </Link>
                      <div className="task-meta">
                        <span className={`badge badge-${task.status}`} data-testid="project-details-task-status">
                          {STATUS_LABELS[task.status] ?? task.status}
                        </span>
                        {task.dueDate && <span>срок: {formatDate(task.dueDate)}</span>}
                      </div>
                    </div>
                    <div className="project-task-actions">
                      <Link to={`/tasks/${task.id}/edit`} className="btn btn-small" data-testid="project-details-task-edit">
                        Редактировать
                      </Link>
                      <button
                        type="button"
                        className="btn btn-small"
                        disabled={pendingTaskId === task.id}
                        onClick={() => handleToggleTask(task)}
                        data-testid="project-details-task-toggle"
                      >
                        {task.status === 'done' ? 'Возобновить' : 'Завершить'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-small"
                        disabled={pendingTaskId === task.id}
                        onClick={() => handleRemoveTask(task)}
                        data-testid="project-details-task-remove"
                      >
                        Убрать из проекта
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              {tasksTotal > PAGE_SIZE && (
                <div className="pager">
                  <button
                    type="button"
                    className="btn"
                    disabled={tasksOffset === 0}
                    onClick={() => setTasksOffset(Math.max(0, tasksOffset - PAGE_SIZE))}
                    data-testid="project-details-tasks-prev"
                  >
                    Назад
                  </button>
                  <span data-testid="project-details-tasks-info">
                    {tasksFrom}–{tasksTo} из {tasksTotal}
                  </span>
                  <button
                    type="button"
                    className="btn"
                    disabled={tasksOffset + PAGE_SIZE >= tasksTotal}
                    onClick={() => setTasksOffset(tasksOffset + PAGE_SIZE)}
                    data-testid="project-details-tasks-next"
                  >
                    Вперёд
                  </button>
                </div>
              )}
            </>
          )}
        </>
      ) : null}
    </section>
  );
}
