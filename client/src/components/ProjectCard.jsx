import { Link } from 'react-router-dom';
// Подписи статусов проекта — общий источник из utils/format.js (замечание ревьюера:
// дубликат с формой «Активный» вместо «Активен» у страницы задачи 11).
import { PROJECT_STATUS_LABELS } from '../utils/format';
import '../pages/ProjectsPage.css';

const EMPTY_STATS = { total: 0, done: 0, active: 0, nextActionId: null, nextActionTitle: null };

/**
 * Карточка проекта: имя, описание, статус, прогресс «done/total»,
 * следующее действие и действия: «Открыть», «Редактировать»,
 * «Завершить»/«Возобновить», «Удалить» (само подтверждение — у родителя).
 */
export default function ProjectCard({ project, pending = false, onToggleStatus, onDelete }) {
  const stats = project.stats ?? EMPTY_STATS;
  const done = project.status === 'done';
  const percent = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;
  return (
    <article className={`project-card${pending ? ' is-pending' : ''}`} data-testid="project-card-root">
      <div className="project-card-main">
        <div className="project-card-head">
          <Link to={`/projects/${project.id}`} className="project-name" data-testid="project-card-name">
            {project.name}
          </Link>
          <span className={`badge badge-project-${project.status}`} data-testid="project-card-status">
            {PROJECT_STATUS_LABELS[project.status] ?? project.status}
          </span>
        </div>
        {project.description && <p className="project-description">{project.description}</p>}
        <div className="project-meta">
          <span className="project-progress" data-testid="project-card-progress">
            Выполнено: {stats.done} из {stats.total}
            <span className="project-progress-bar" aria-hidden="true">
              <span className="project-progress-fill" style={{ width: `${percent}%` }} />
            </span>
          </span>
          {stats.nextActionId ? (
            <Link to={`/tasks/${stats.nextActionId}`} className="context" data-testid="project-card-next-action">
              Следующее: {stats.nextActionTitle}
            </Link>
          ) : (
            <span className="project-no-next" data-testid="project-card-no-next">
              Нет следующего действия
            </span>
          )}
        </div>
      </div>
      <div className="project-actions">
        <Link to={`/projects/${project.id}`} className="btn btn-small" data-testid="project-card-open">
          Открыть
        </Link>
        <Link to={`/projects/${project.id}/edit`} className="btn btn-small" data-testid="project-card-edit">
          Редактировать
        </Link>
        <button
          type="button"
          className="btn btn-small"
          disabled={pending}
          onClick={() => onToggleStatus(project)}
          data-testid="project-card-toggle-status"
        >
          {done ? 'Возобновить' : 'Завершить'}
        </button>
        <button
          type="button"
          className="btn btn-danger btn-small"
          disabled={pending}
          onClick={() => onDelete(project)}
          data-testid="project-card-delete"
        >
          Удалить
        </button>
      </div>
    </article>
  );
}
