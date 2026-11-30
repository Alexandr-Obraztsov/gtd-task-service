import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from './ConfirmDialog';
import { flags } from '../perf/flags';
import { countRender } from '../perf/stats';
import { STATUS_LABELS, formatDate } from '../utils/format';

// Просрочено: срок уже прошёл, а задача не завершена.
function isOverdue(task, now = new Date()) {
  return task.status !== 'done' && task.dueDate != null && new Date(task.dueDate) < now;
}

function TaskItemView({ task, contextName, projectName, canDelete, onToggle, onRemove }) {
  countRender('TaskItem');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const done = task.status === 'done';
  const overdue = isOverdue(task);
  return (
    <li className={`task-item${task.pending ? ' is-pending' : ''}${done ? ' is-done' : ''}${overdue ? ' task-item--overdue' : ''}`}>
      <input
        type="checkbox"
        checked={done}
        disabled={task.pending}
        aria-busy={task.pending ? true : undefined}
        onChange={() => onToggle(task.id)}
        aria-label={`Выполнено: ${task.title}`}
        data-testid="task-item-toggle"
      />
      <div className="task-main">
        {task.pending ? (
          <span className="task-title">{task.title}</span>
        ) : (
          <Link className="task-title" to={`/tasks/${task.id}`} data-testid="task-item-title">
            {task.title}
          </Link>
        )}
        <div className="task-meta">
          <span className={`badge badge-${task.status}`}>{STATUS_LABELS[task.status]}</span>
          {overdue && (
            <span className="overdue" data-testid="task-item-overdue">
              Просрочено: {formatDate(task.dueDate)}
            </span>
          )}
          {task.contextId && (
            <Link className="context" to={`/tasks?contextId=${task.contextId}`} data-testid="task-item-context">
              {contextName ?? `Контекст #${task.contextId}`}
            </Link>
          )}
          {task.projectId && (
            <Link className="project" to={`/projects/${task.projectId}`} data-testid="task-item-project">
              {projectName ?? `Проект #${task.projectId}`}
            </Link>
          )}
          {task.waitingFor && (
            <span className="waiting-for" data-testid="task-item-waiting">
              Ждём: {task.waitingFor}
            </span>
          )}
          {task.dueDate && <span>срок: {formatDate(task.dueDate)}</span>}
          {/* Живой регион смонтирован всегда: скринридер объявит появление текста во время запроса. */}
          <span className="task-saving" aria-live="polite" data-testid="task-item-saving">
            {task.pending ? 'сохраняется…' : ''}
          </span>
        </div>
      </div>
      {canDelete && (
        <button
          type="button"
          className="btn btn-danger btn-small"
          disabled={task.pending}
          onClick={() => setConfirmingDelete(true)}
          data-testid="task-item-delete"
        >
          Удалить
        </button>
      )}
      {confirmingDelete && (
        <ConfirmDialog
          title="Удалить задачу?"
          message={`Задача «${task.title}» будет удалена безвозвратно.`}
          onConfirm={() => {
            setConfirmingDelete(false);
            onRemove(task.id);
          }}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
    </li>
  );
}

// React.memo: строка перерисовывается, только если изменились её props.
// Колбэки приходят из родителя через useCallback, поэтому сравнение по ссылке работает.
export const TaskItem = flags.memo ? memo(TaskItemView) : TaskItemView;
