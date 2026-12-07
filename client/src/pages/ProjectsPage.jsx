import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteProject, listProjects, updateProject } from '../api/projects';
import { isCancelled, normalizeError } from '../api/errors';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { ConfirmDialog } from '../components/ConfirmDialog';
import ProjectCard from '../components/ProjectCard';
import './ProjectsPage.css';

const PAGE_SIZE = 20;

export default function ProjectsPage() {
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingId, setPendingId] = useState(null); // проект, над которым сейчас идёт действие
  const [actionError, setActionError] = useState(null);
  const [deleting, setDeleting] = useState(null); // проект, ожидающий подтверждения удаления

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    listProjects({ status, limit: PAGE_SIZE, offset }, controller.signal)
      .then((data) => {
        setPage({ items: data.items, total: data.total });
        setLoading(false);
      })
      .catch((caught) => {
        if (!isCancelled(caught)) {
          setError(normalizeError(caught));
          setLoading(false);
        }
      });
    return () => controller.abort(); // устаревший запрос отменяется
  }, [status, offset, reloadKey]);

  function reload() {
    setReloadKey((key) => key + 1);
  }

  function handleStatusChange(value) {
    setStatus(value);
    setOffset(0); // смена фильтра сбрасывает страницу
  }

  async function handleToggleStatus(project) {
    setPendingId(project.id);
    setActionError(null);
    try {
      // «Завершить» переводит проект в done, «Возобновить» возвращает в active.
      await updateProject(project.id, { status: project.status === 'done' ? 'active' : 'done' });
      reload();
    } catch (caught) {
      setActionError(normalizeError(caught));
    } finally {
      setPendingId(null);
    }
  }

  async function handleDeleteConfirm() {
    const project = deleting;
    setDeleting(null);
    if (!project) return;
    setPendingId(project.id);
    setActionError(null);
    try {
      await deleteProject(project.id);
      if (page.items.length === 1 && offset > 0) {
        setOffset(offset - PAGE_SIZE); // на странице осталась одна карточка — уходим назад
      } else {
        reload();
      }
    } catch (caught) {
      setActionError(normalizeError(caught));
    } finally {
      setPendingId(null);
    }
  }

  const total = page.total;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE_SIZE, total);
  return (
    <section data-testid="projects-root">
      <div className="page-head">
        <h1>Проекты</h1>
        <Link to="/projects/new" className="btn btn-primary" data-testid="projects-new-link">
          Новый проект
        </Link>
      </div>

      <div className="filters">
        <select
          value={status}
          onChange={(event) => handleStatusChange(event.target.value)}
          aria-label="Фильтр по статусу"
          data-testid="projects-status-filter"
        >
          <option value="">Все статусы</option>
          <option value="active">Активные</option>
          <option value="someday">Когда-нибудь</option>
          <option value="done">Завершённые</option>
        </select>
        <span className="total" data-testid="projects-total">
          Всего: {total}
        </span>
      </div>

      {actionError && <ErrorMessage error={actionError} />}

      {loading ? (
        <div data-testid="projects-loading">
          <Spinner label="Загрузка проектов…" />
        </div>
      ) : error ? (
        <ErrorMessage error={error} onRetry={reload} />
      ) : page.items.length === 0 ? (
        <div data-testid="projects-empty">
          <EmptyState title="Проектов пока нет" hint="Проект группирует задачи: планируйте этапы и следите за прогрессом.">
            <Link to="/projects/new" className="btn btn-primary" data-testid="projects-empty-new-link">
              Создать первый проект
            </Link>
          </EmptyState>
        </div>
      ) : (
        <>
          <ul className="project-list" data-testid="projects-list">
            {page.items.map((project) => (
              <li key={project.id}>
                <ProjectCard
                  project={project}
                  pending={pendingId === project.id}
                  onToggleStatus={handleToggleStatus}
                  onDelete={setDeleting}
                />
              </li>
            ))}
          </ul>
          {total > PAGE_SIZE && (
            <div className="pager">
              <button
                type="button"
                className="btn"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                data-testid="projects-page-prev"
              >
                Назад
              </button>
              <span data-testid="projects-page-info">
                {from}–{to} из {total}
              </span>
              <button
                type="button"
                className="btn"
                disabled={offset + PAGE_SIZE >= total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
                data-testid="projects-page-next"
              >
                Вперёд
              </button>
            </div>
          )}
        </>
      )}

      {deleting && (
        <ConfirmDialog
          title="Удалить проект?"
          message={`Проект «${deleting.name}» будет удалён безвозвратно. Его задачи останутся, но без проекта.`}
          confirmLabel="Удалить"
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
