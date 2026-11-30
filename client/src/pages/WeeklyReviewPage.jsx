import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getWeeklyReview } from '../api/review';
import { isCancelled, normalizeError } from '../api/errors';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { STATUS_LABELS, formatDate } from '../utils/format';
import './WeeklyReviewPage.css';

// Счётчики задач по статусам (C2 review.weekly: counts) — подписи из общего глоссария.
const COUNT_ITEMS = [
  { key: 'inbox', label: STATUS_LABELS.inbox },
  { key: 'next', label: STATUS_LABELS.next },
  { key: 'waiting', label: STATUS_LABELS.waiting },
  { key: 'scheduled', label: STATUS_LABELS.scheduled },
  { key: 'someday', label: STATUS_LABELS.someday },
  { key: 'done', label: STATUS_LABELS.done },
];

// Обзор пуст, если по всем счётчикам нули и ни один список не заполнен.
function isReviewEmpty(review) {
  const counts = review?.counts ?? {};
  const noCounts = COUNT_ITEMS.every((item) => !counts[item.key]);
  return (
    noCounts &&
    (review?.overdue ?? []).length === 0 &&
    (review?.dueSoon ?? []).length === 0 &&
    (review?.projectsWithoutNext ?? []).length === 0 &&
    (review?.staleWaiting ?? []).length === 0 &&
    (review?.someday ?? []).length === 0
  );
}

function TaskLine({ task, meta }) {
  return (
    <li>
      <Link className="review-task-link" to={`/tasks/${task.id}`}>
        {task.title}
      </Link>
      {meta && <span className="review-meta">{meta}</span>}
    </li>
  );
}

// Список с пустой подписью, когда элементов нет.
function ReviewList({ testId, emptyTestId, items, renderItem, emptyText }) {
  if (items.length === 0) {
    return (
      <p className="review-empty" data-testid={emptyTestId}>
        {emptyText}
      </p>
    );
  }
  return (
    <ul className="review-list" data-testid={testId}>
      {items.map(renderItem)}
    </ul>
  );
}

export default function WeeklyReviewPage() {
  const [review, setReview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    getWeeklyReview(controller.signal)
      .then((data) => {
        setReview(data);
        setLoading(false);
      })
      .catch((loadError) => {
        if (!isCancelled(loadError)) {
          setError(normalizeError(loadError));
          setLoading(false);
        }
      });
    return () => controller.abort(); // устаревший запрос отменяется при повторной загрузке
  }, [reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);

  let body;
  if (error) {
    body = <ErrorMessage error={error} onRetry={reload} />;
  } else if (loading && !review) {
    body = <Spinner label="Загружаем обзор…" />;
  } else if (!loading && !error && review && isReviewEmpty(review)) {
    body = <EmptyState title="Дел для обзора нет" hint="Добавьте первую задачу во входящие — обзор появится автоматически." />;
  } else if (review) {
    const { period, counts, completedLastWeek, overdue, dueSoon, projectsWithoutNext, staleWaiting, someday } = review;
    body = (
      <>
        <p className="review-period" data-testid="weekly-review-period">
          Период: {formatDate(period.from)} — {formatDate(period.to)}
        </p>
        <p className="hint" data-testid="weekly-review-generated">
          Данные сформированы: {formatDate(review.generatedAt)}
        </p>

        <ul className="review-counts" data-testid="weekly-review-counts">
          {COUNT_ITEMS.map((item) => (
            <li key={item.key} data-testid={`weekly-review-count-${item.key}`}>
              <span className="review-count-value">{counts[item.key] ?? 0}</span>
              <span className="review-count-label">{item.label}</span>
            </li>
          ))}
        </ul>

        <section className="review-section">
          <h2>Чек-лист обзора</h2>
          <ul className="review-checklist" data-testid="weekly-review-checklist">
            <li>
              <Link to="/inbox" data-testid="weekly-review-link-inbox">
                Разобрать входящие ({counts.inbox ?? 0})
              </Link>
            </li>
            <li>
              <Link to="/tasks?status=scheduled" data-testid="weekly-review-link-scheduled">
                Запланированные ({counts.scheduled ?? 0})
              </Link>
            </li>
            <li>
              <Link to="/tasks?status=waiting" data-testid="weekly-review-link-waiting">
                Жду ({counts.waiting ?? 0})
              </Link>
            </li>
            <li>
              <Link to="/tasks?status=someday" data-testid="weekly-review-link-someday">
                Когда-нибудь ({counts.someday ?? 0})
              </Link>
            </li>
            <li>
              <Link to="/tasks?status=done" data-testid="weekly-review-link-done">
                Выполнено за неделю: {completedLastWeek ?? 0}
              </Link>
            </li>
          </ul>
        </section>

        <section className="review-section">
          <h2>Просроченные ({overdue.length})</h2>
          <ReviewList
            testId="weekly-review-overdue-list"
            emptyTestId="weekly-review-overdue-empty"
            items={overdue}
            emptyText="Просроченных задач нет."
            renderItem={(task) => (
              <TaskLine key={task.id} task={task} meta={`Просрочено: ${formatDate(task.dueDate)}`} />
            )}
          />
        </section>

        <section className="review-section">
          <h2>Предстоящие ({dueSoon.length})</h2>
          <ReviewList
            testId="weekly-review-due-soon-list"
            emptyTestId="weekly-review-due-soon-empty"
            items={dueSoon}
            emptyText="Задач с ближайшим сроком нет."
            renderItem={(task) => <TaskLine key={task.id} task={task} meta={`Срок: ${formatDate(task.dueDate)}`} />}
          />
        </section>

        <section className="review-section">
          <h2>Застрявшие ожидания ({staleWaiting.length})</h2>
          <ReviewList
            testId="weekly-review-stale-list"
            emptyTestId="weekly-review-stale-empty"
            items={staleWaiting}
            emptyText="Застрявших ожиданий нет."
            renderItem={(task) => (
              <TaskLine
                key={task.id}
                task={task}
                meta={`Ждём: ${task.waitingFor || '—'} · обновлено ${formatDate(task.updatedAt)}`}
              />
            )}
          />
        </section>

        <section className="review-section">
          <h2>Проекты «Когда-нибудь» ({someday.length})</h2>
          <ReviewList
            testId="weekly-review-someday-list"
            emptyTestId="weekly-review-someday-empty"
            items={someday}
            emptyText="Проектов «Когда-нибудь» нет."
            renderItem={(project) => (
              <li key={project.id}>
                <Link className="review-task-link" to={`/projects/${project.id}`}>
                  {project.name}
                </Link>
                {project.description && <span className="review-meta">{project.description}</span>}
              </li>
            )}
          />
        </section>

        <section className="review-section">
          <h2>Проекты без следующего действия ({projectsWithoutNext.length})</h2>
          <ReviewList
            testId="weekly-review-without-next-list"
            emptyTestId="weekly-review-without-next-empty"
            items={projectsWithoutNext}
            emptyText="У всех активных проектов есть следующее действие."
            renderItem={(project) => (
              <li key={project.id}>
                <Link className="review-task-link" to={`/projects/${project.id}`}>
                  {project.name}
                </Link>
                <span className="review-meta">Незавершённых задач: {project.active}</span>
              </li>
            )}
          />
        </section>
      </>
    );
  }

  return (
    <section data-testid="weekly-review-root">
      <div className="page-head">
        <h1>Обзор недели</h1>
        <button type="button" className="btn" onClick={reload} disabled={loading} data-testid="weekly-review-refresh">
          Обновить
        </button>
      </div>
      {body}
    </section>
  );
}
