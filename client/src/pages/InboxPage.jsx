import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listContexts } from '../api/contexts';
import { listProjects } from '../api/projects';
import { isCancelled } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { useInbox } from '../hooks/useInbox';
import { STATUS_LABELS, formatDate, fromInputValue, formatShort } from '../utils/format';

const PAGE_SIZE = 20;

// Строка входящей задачи с действиями разбора (C4: обработка входящих).
function InboxRow({ task, contextNames, projectNames, contexts, projects, canDelete, onProcess, onDelete }) {
  const [action, setAction] = useState(null); // 'waiting' | 'schedule' | null
  const [waitingDraft, setWaitingDraft] = useState('');
  const [scheduleDraft, setScheduleDraft] = useState('');
  const [actionError, setActionError] = useState(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function closeForm() {
    setAction(null);
    setWaitingDraft('');
    setScheduleDraft('');
    setActionError(null);
  }

  function openForm(kind) {
    setAction(kind);
    setWaitingDraft('');
    setScheduleDraft('');
    setActionError(null);
  }

  function submitWaiting() {
    const waitingFor = waitingDraft.trim();
    if (!waitingFor) {
      setActionError('Укажите, кого или чего ждём');
      return;
    }
    onProcess(task.id, { status: 'waiting', waitingFor });
    closeForm();
  }

  function submitSchedule() {
    if (!scheduleDraft) {
      setActionError('Укажите срок задачи');
      return;
    }
    onProcess(task.id, { status: 'scheduled', dueDate: fromInputValue(scheduleDraft) });
    closeForm();
  }

  return (
    <li className="task-item inbox-row">
      <div className="task-main">
        <Link className="task-title" to={`/tasks/${task.id}`} data-testid="inbox-task-title">
          {task.title}
        </Link>
        <div className="task-meta">
          <span className={`badge badge-${task.status}`}>{STATUS_LABELS[task.status]}</span>
          {task.contextId && <span className="tag tag--context">{contextLabel(contextNames[task.contextId], task.contextId)}</span>}
          {task.projectId && <span className="tag tag--project"><i className={`dot dot-${task.projectId % 6}`} aria-hidden="true" />{projectNames[task.projectId] ?? `Проект #${task.projectId}`}</span>}
          {task.dueDate && <span className="task-due">срок: {formatShort(task.dueDate)}</span>}
        </div>
        {actionError && (
          <span className="field-error" role="alert" data-testid="inbox-action-error">
            {actionError}
          </span>
        )}
        {action === 'waiting' && (
          <div className="inbox-process">
            <input
              type="text"
              value={waitingDraft}
              maxLength={200}
              placeholder="Кого или чего ждём?"
              aria-label="Ждём"
              onChange={(event) => setWaitingDraft(event.target.value)}
              data-testid="inbox-waiting-input"
            />
            <button type="button" className="btn btn-primary btn-small" onClick={submitWaiting} data-testid="inbox-waiting-submit">
              Подтвердить
            </button>
            <button type="button" className="btn btn-small" onClick={closeForm} data-testid="inbox-waiting-cancel">
              Отмена
            </button>
          </div>
        )}
        {action === 'schedule' && (
          <div className="inbox-process">
            <input
              type="datetime-local"
              value={scheduleDraft}
              aria-label="Срок"
              onChange={(event) => setScheduleDraft(event.target.value)}
              data-testid="inbox-schedule-input"
            />
            <button type="button" className="btn btn-primary btn-small" onClick={submitSchedule} data-testid="inbox-schedule-submit">
              Подтвердить
            </button>
            <button type="button" className="btn btn-small" onClick={closeForm} data-testid="inbox-schedule-cancel">
              Отмена
            </button>
          </div>
        )}
        <div className="inbox-actions">
          <button type="button" className="btn btn-small" onClick={() => onProcess(task.id, { status: 'next' })} data-testid="inbox-action-next">
            Следующее
          </button>
          <button type="button" className="btn btn-small" onClick={() => openForm('waiting')} data-testid="inbox-action-waiting">
            Жду
          </button>
          <button type="button" className="btn btn-small" onClick={() => openForm('schedule')} data-testid="inbox-action-schedule">
            Запланировать
          </button>
          <button type="button" className="btn btn-small" onClick={() => onProcess(task.id, { status: 'someday' })} data-testid="inbox-action-someday">
            Когда-нибудь
          </button>
          <button type="button" className="btn btn-small" onClick={() => onProcess(task.id, { status: 'done' })} data-testid="inbox-action-done">
            Готово
          </button>
          <select
            value={task.projectId ?? ''}
            aria-label="Проект задачи"
            onChange={(event) => onProcess(task.id, { projectId: event.target.value === '' ? null : Number(event.target.value) })}
            data-testid="inbox-action-project"
          >
            <option value="">Проект…</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
          <select
            value={task.contextId ?? ''}
            aria-label="Контекст задачи"
            onChange={(event) => onProcess(task.id, { contextId: event.target.value === '' ? null : Number(event.target.value) })}
            data-testid="inbox-action-context"
          >
            <option value="">Контекст…</option>
            {contexts.map((context) => (
              <option key={context.id} value={context.id}>
                {context.name}
              </option>
            ))}
          </select>
          {canDelete && (
            <button type="button" className="btn btn-danger btn-small" onClick={() => setConfirmingDelete(true)} data-testid="inbox-action-delete">
              Удалить
            </button>
          )}
        </div>
      </div>
      {confirmingDelete && (
        <ConfirmDialog
          title="Удалить задачу?"
          message={`Задача «${task.title}» будет удалена безвозвратно.`}
          onConfirm={() => {
            setConfirmingDelete(false);
            onDelete(task.id);
          }}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
    </li>
  );
}

// Контекст показывается ярлыком «@дом»; имя без «@» приходит с сервера.
function contextLabel(name, id) {
  if (!name) return `Контекст #${id}`;
  return name.startsWith('@') ? name : `@${name}`;
}

export default function InboxPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(0);
  const [contexts, setContexts] = useState([]);
  const [projects, setProjects] = useState([]);
  const [refsError, setRefsError] = useState(false);
  const [refsKey, setRefsKey] = useState(0);

  const { items, total, loading, error, mutationError, reload, process, remove, dismissMutationError } = useInbox({
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  // Контексты и проекты нужны для действий «Контекст»/«Проект» и подписей строк;
  // разбор входящих работает и без них — только с резервными подписями «#id».
  useEffect(() => {
    const controller = new AbortController();
    let failed = 0;
    const loadContexts = listContexts(controller.signal)
      .then((list) => setContexts(list))
      .catch((loadError) => {
        if (!isCancelled(loadError)) failed += 1;
        return [];
      });
    const loadProjects = listProjects({ limit: 100 }, controller.signal)
      .then((result) => setProjects(result.items))
      .catch((loadError) => {
        if (!isCancelled(loadError)) failed += 1;
        return [];
      });
    Promise.all([loadContexts, loadProjects]).then(() => setRefsError(failed > 0));
    return () => controller.abort();
  }, [refsKey]);

  // После разбора последней задачи на текущей странице возвращаемся на предыдущую.
  useEffect(() => {
    if (!loading && items.length === 0 && page > 0) {
      setPage((current) => current - 1);
    }
  }, [loading, items.length, page]);

  const canDelete = user.role === 'admin';
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const contextNames = Object.fromEntries(contexts.map((context) => [context.id, context.name]));
  const projectNames = Object.fromEntries(projects.map((project) => [project.id, project.name]));

  let body;
  if (error) {
    body = <ErrorMessage error={error} onRetry={reload} />;
  } else if (loading && items.length === 0) {
    body = <Spinner label="Загружаем входящие…" />;
  } else if (items.length === 0) {
    body = (
      <EmptyState title="Входящие пусты" hint="Новые задачи попадают сюда со страницы задач.">
        <Link className="btn btn-primary" to="/tasks" data-testid="inbox-empty-tasks-link">
          Перейти к задачам
        </Link>
      </EmptyState>
    );
  } else {
    body = (
      <ul className={`task-list${loading ? ' is-refreshing' : ''}`} aria-busy={loading}>
        {items.map((task) => (
          <InboxRow
            key={task.id}
            task={task}
            contextNames={contextNames}
            projectNames={projectNames}
            contexts={contexts}
            projects={projects}
            canDelete={canDelete}
            onProcess={process}
            onDelete={remove}
          />
        ))}
      </ul>
    );
  }

  return (
    <section data-testid="inbox-root">
      <div className="page-head">
        <h1>Входящие</h1>
        <span className="total" data-testid="inbox-counter">
          Всего входящих: {total}
        </span>
      </div>

      {refsError && (
        <div className="state state-error" role="alert" data-testid="inbox-refs-error">
          <span>Не удалось загрузить контексты и проекты.</span>{' '}
          <button type="button" className="btn btn-small" onClick={() => setRefsKey((key) => key + 1)} data-testid="inbox-refs-retry">
            Повторить
          </button>
        </div>
      )}

      {mutationError && (
        <div className="state state-error" role="alert" data-testid="inbox-mutation-error">
          <span>{mutationError.message}</span>
          <button type="button" className="btn btn-small" onClick={dismissMutationError} data-testid="inbox-mutation-error-dismiss">
            Закрыть
          </button>
        </div>
      )}

      {body}

      {!error && total > PAGE_SIZE && (
        <div className="pager">
          <button type="button" className="btn" disabled={page === 0} onClick={() => setPage(page - 1)} data-testid="inbox-pager-prev">
            Назад
          </button>
          <span>
            Страница {page + 1} из {pages}
          </span>
          <button type="button" className="btn" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} data-testid="inbox-pager-next">
            Вперёд
          </button>
        </div>
      )}
    </section>
  );
}
