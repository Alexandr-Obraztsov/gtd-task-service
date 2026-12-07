import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import { flags } from '../perf/flags';
import { countRender } from '../perf/stats';
import { STATUS_LABELS, formatShort } from '../utils/format';

// Просрочено: срок уже прошёл, а задача не завершена.
function isOverdue(task, now = new Date()) {
  return task.status !== 'done' && task.dueDate != null && new Date(task.dueDate) < now;
}

// Цветная точка проекта детерминирована по id проекта: без изменения сервера.
function projectDotClass(projectId) {
  return `dot dot-${Math.abs(Number(projectId) || 0) % 6}`;
}

// Контекст в строке показывается как ярлык «@дом»; имя без «@» получаем от сервера.
function contextLabel(contextName, contextId) {
  if (!contextName) return `Контекст #${contextId}`;
  return contextName.startsWith('@') ? contextName : `@${contextName}`;
}

function TaskItemView({ task, contextName, projectName, canDelete, onToggle, onRemove }) {
  countRender('TaskItem');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const done = task.status === 'done';
  const overdue = isOverdue(task);
  const classes = [
    'task-item',
    `task-item--${task.status}`,
    task.pending ? 'is-pending' : '',
    done ? 'is-done' : '',
    overdue ? 'task-item--overdue' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <li className={classes}>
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
            <span className="overdue task-due" data-testid="task-item-overdue">
              Просрочено: {formatShort(task.dueDate)}
            </span>
          )}
          {task.dueDate && !overdue && <span className="task-due">срок: {formatShort(task.dueDate)}</span>}
          {task.contextId && (
            <Link
              className="tag tag--context"
              to={`/tasks?contextId=${task.contextId}`}
              data-testid="task-item-context"
            >
              {contextLabel(contextName, task.contextId)}
            </Link>
          )}
          {task.projectId && (
            <Link className="tag tag--project" to={`/projects/${task.projectId}`} data-testid="task-item-project">
              <i className={projectDotClass(task.projectId)} aria-hidden="true" />
              {projectName ?? `Проект #${task.projectId}`}
            </Link>
          )}
          {task.waitingFor && (
            <span className="waiting-for" data-testid="task-item-waiting">
              Ждём: {task.waitingFor}
            </span>
          )}
          {/* Живой регион смонтирован всегда: скринридер объявит появление текста во время запроса. */}
          <span className="task-saving" aria-live="polite" data-testid="task-item-saving">
            {task.pending ? 'сохраняется…' : ''}
          </span>
        </div>
      </div>
      {canDelete && (
        <div className="task-actions">
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-small task-delete"
            disabled={task.pending}
            onClick={() => setConfirmingDelete(true)}
            aria-label="Удалить"
            title="Удалить"
            data-testid="task-item-delete"
          >
            <Trash2 className="icon-sm" />
          </button>
        </div>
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
