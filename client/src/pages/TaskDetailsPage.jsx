import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { listContexts } from '../api/contexts';
import { listProjects } from '../api/projects';
import { isCancelled, normalizeError } from '../api/errors';
import { deleteTask, getTask } from '../api/tasks';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { INBOX_UPDATED_EVENT } from '../hooks/useInbox';
import { STATUS_LABELS, formatDate, formatDateTime } from '../utils/format';

// Просрочено: срок уже прошёл, а задача не завершена.
function isOverdue(task, now = new Date()) {
  return task.status !== 'done' && task.dueDate != null && new Date(task.dueDate) < now;
}

export default function TaskDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState({ loading: true, task: null, contextName: null, projectName: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [deleteError, setDeleteError] = useState(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, task: null, contextName: null, projectName: null, error: null });
    // Контексты и проекты нужны только для имён: их отсутствие не мешает карточке.
    Promise.all([
      getTask(id, controller.signal),
      listContexts(controller.signal).catch(() => []),
      listProjects({ limit: 100 }, controller.signal).then((result) => result.items).catch(() => []),
    ])
      .then(([task, contexts, projects]) => {
        const context = contexts.find((item) => item.id === task.contextId);
        const project = projects.find((item) => item.id === task.projectId);
        setState({ loading: false, task, contextName: context?.name ?? null, projectName: project?.name ?? null, error: null });
      })
      .catch((error) => {
        if (!isCancelled(error)) {
          setState({ loading: false, task: null, contextName: null, projectName: null, error: normalizeError(error) });
        }
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  const handleDelete = useCallback(async () => {
    setConfirmingDelete(false);
    try {
      await deleteTask(id);
      window.dispatchEvent(new CustomEvent(INBOX_UPDATED_EVENT));
      navigate('/tasks');
    } catch (error) {
      setDeleteError(normalizeError(error));
    }
  }, [id, navigate]);

  const { loading, task, contextName, projectName, error } = state;
  if (loading) return <Spinner label="Загружаем задачу…" />;

  const backLink = (
    <p>
      <Link to="/tasks" data-testid="task-details-back">
        ← К списку задач
      </Link>
    </p>
  );

  if (error) {
    // 404 и 403 повтором не исправить: задача не существует или чужая.
    const canRetry = error.status !== 404 && error.status !== 403;
    return (
      <>
        {backLink}
        <ErrorMessage error={error} onRetry={canRetry ? () => setReloadKey((key) => key + 1) : undefined} />
      </>
    );
  }

  const overdue = isOverdue(task);

  return (
    <article className="card">
      {backLink}
      <h1>{task.title}</h1>
      <div className="row-wrap badges-row">
        <span className={`badge badge-${task.status}`}>{STATUS_LABELS[task.status]}</span>
        {overdue && (
          <span className="badge badge-overdue" data-testid="task-details-overdue">
            Просрочено: {formatDate(task.dueDate)}
          </span>
        )}
      </div>
      <dl className="details">
        <dt>Заметки</dt>
        <dd>{task.notes || '—'}</dd>
        <dt>Контекст</dt>
        <dd>{contextName ? <span className="tag tag--context">{contextName}</span> : '—'}</dd>
        <dt>Проект</dt>
        <dd>
          {task.projectId ? (
            <Link
              className="tag tag--project"
              to={`/projects/${task.projectId}`}
              data-testid="task-details-project"
            >
              {projectName ?? `Проект #${task.projectId}`}
            </Link>
          ) : (
            '—'
          )}
        </dd>
        <dt>Ждём</dt>
        <dd data-testid="task-details-waiting">{task.waitingFor || '—'}</dd>
        <dt>Срок</dt>
        <dd>{formatDate(task.dueDate)}</dd>
        <dt>Напоминание</dt>
        <dd>{formatDate(task.remindAt)}</dd>
        <dt>Выполнено</dt>
        <dd data-testid="task-details-completed">{task.completedAt ? formatDateTime(task.completedAt) : '—'}</dd>
        <dt>Создана</dt>
        <dd>{formatDate(task.createdAt)}</dd>
        <dt>Изменена</dt>
        <dd>{formatDate(task.updatedAt)}</dd>
      </dl>
      {deleteError && <ErrorMessage error={deleteError} />}
      <div className="actions">
        <Link className="btn btn-primary" to={`/tasks/${task.id}/edit`} data-testid="task-details-edit">
          Редактировать
        </Link>
        {(user?.role === 'admin' || task.ownerId === user?.id) && (
          <button type="button" className="btn btn-danger" onClick={() => setConfirmingDelete(true)} data-testid="task-details-delete">
            Удалить
          </button>
        )}
      </div>
      {confirmingDelete && (
        <ConfirmDialog
          title="Удалить задачу?"
          message={`Задача «${task.title}» будет удалена безвозвратно.`}
          onConfirm={handleDelete}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
    </article>
  );
}
