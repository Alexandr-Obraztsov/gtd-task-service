import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AtSign, BellRing, Check, Inbox } from 'lucide-react';
import ListShape from '../components/Shapes';
import { listNotifications } from '../api/notifications';
import { getWeeklyReview } from '../api/review';
import { patchTask } from '../api/tasks';
import { isCancelled, normalizeError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { INBOX_UPDATED_EVENT } from '../hooks/useInbox';
import { STATUS_LABELS, formatDate } from '../utils/format';
import './HomePage.css';

const UNREAD_LIMIT = 5;

const NOTIFICATION_TYPE_LABELS = { reminder: 'Напоминание', due: 'Срок' };

// Списки GTD панели «Сегодня»: статус, ссылка-пресет и data-testid.
const GTD_LISTS = [
  { status: 'inbox', label: STATUS_LABELS.inbox, testid: 'home-count-inbox' },
  { status: 'next', label: STATUS_LABELS.next, testid: 'home-count-next' },
  { status: 'waiting', label: STATUS_LABELS.waiting, testid: 'home-count-waiting' },
  { status: 'scheduled', label: STATUS_LABELS.scheduled, testid: 'home-count-scheduled' },
  { status: 'someday', label: STATUS_LABELS.someday, testid: 'home-count-someday' },
  { status: 'done', label: STATUS_LABELS.done, testid: 'home-count-done' },
];

// Последние 5 непрочитанных уведомлений со ссылкой на полный список.
function NotificationsCard({ loading, error, items, onRetry }) {
  return (
    <section className="today-card" data-testid="home-notifications-root">
      <h2>Непрочитанные уведомления</h2>
      {loading ? (
        <Spinner label="Загружаем уведомления…" />
      ) : error ? (
        <ErrorMessage error={error} onRetry={onRetry} />
      ) : items.length === 0 ? (
        <EmptyState title="Непрочитанных уведомлений нет" hint="Напоминания и наступившие сроки появятся здесь." />
      ) : (
        <ul className="today-list">
          {items.map((notification) => (
            <li key={notification.id} className="today-item" data-testid="home-notification-item">
              <span className={`badge badge-${notification.type}`} data-testid="home-notification-type">
                {NOTIFICATION_TYPE_LABELS[notification.type] ?? notification.type}
              </span>
              <div className="today-main">
                {notification.taskId ? (
                  <Link className="today-title" to={`/tasks/${notification.taskId}`} data-testid="home-notification-title">
                    {notification.title}
                  </Link>
                ) : (
                  <span className="today-title" data-testid="home-notification-title">
                    {notification.title}
                  </span>
                )}
                <div className="today-meta">
                  <span>{notification.message}</span>
                  <span>{formatDate(notification.createdAt)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="today-card-link">
        <Link to="/notifications" data-testid="home-notifications-all-link">
          Все уведомления
        </Link>
      </p>
    </section>
  );
}

// Задачи с dueDate не позже конца текущего дня и статусом не done:
// просроченные отмечены бейджем «Просрочено», «готово» работает.
function TodayTasksCard({ loading, error, tasks, busyId, taskError, onRetry, onToggleDone }) {
  return (
    <section className="today-card" data-testid="home-today-root">
      <h2>Задачи на сегодня</h2>
      {loading ? (
        <Spinner label="Загружаем задачи на сегодня…" />
      ) : error ? (
        <ErrorMessage error={error} onRetry={onRetry} />
      ) : tasks.length === 0 ? (
        <EmptyState title="На сегодня задач нет" hint="Задачи со сроком сегодня и просроченные появятся здесь." />
      ) : (
        <ul className="today-list">
          {tasks.map((task) => {
            const overdue = new Date(task.dueDate) < new Date();
            return (
              <li
                key={task.id}
                className={`today-item${overdue ? ' is-overdue' : ''}`}
                data-testid="home-today-task-item"
              >
                <input
                  type="checkbox"
                  checked={false}
                  disabled={busyId === task.id}
                  onChange={() => onToggleDone(task)}
                  aria-label={`Выполнено: ${task.title}`}
                  data-testid="home-today-task-toggle"
                />
                <div className="today-main">
                  <Link className="today-title" to={`/tasks/${task.id}`} data-testid="home-today-task-title">
                    {task.title}
                  </Link>
                  <div className="today-meta">
                    <span className={`badge badge-${task.status}`}>{STATUS_LABELS[task.status]}</span>
                    <span>срок: {formatDate(task.dueDate)}</span>
                    {overdue && (
                      <span className="badge badge-overdue" data-testid="home-today-task-overdue">
                        Просрочено
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {taskError && (
        <div className="state state-error" role="alert" data-testid="home-today-task-error">
          <span>{taskError}</span>
        </div>
      )}
    </section>
  );
}

// Счётчики по спискам GTD — пресеты фильтра списка задач.
function GtdCountsCard({ counts }) {
  return (
    <section className="today-card" data-testid="home-counts-root">
      <h2>Списки GTD</h2>
      <ul className="gtd-counts">
        {GTD_LISTS.map(({ status, label, testid }) => (
          <li key={status}>
            <Link className="gtd-count" to={`/tasks?status=${status}`} data-testid={testid}>
              <span className="gtd-count-value">{counts?.[status] ?? 0}</span>
              <span className="gtd-count-label">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Проекты без следующего действия (из GET /review/weekly).
function ProjectsWithoutNextCard({ projects }) {
  const list = projects ?? [];
  return (
    <section className="today-card" data-testid="home-projects-root">
      <h2>Проекты без следующего действия</h2>
      {list.length === 0 ? (
        <EmptyState title="Таких проектов нет" hint="У каждого активного проекта с задачами есть следующее действие." />
      ) : (
        <ul className="today-list">
          {list.map((project) => (
            <li key={project.id} className="today-item" data-testid="home-project-without-next">
              <div className="today-main">
                <Link className="today-title" to={`/projects/${project.id}`} data-testid="home-project-without-next-link">
                  {project.name}
                </Link>
                <div className="today-meta">
                  <span>активных задач: {project.active}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Панель «Сегодня» авторизованного пользователя.
function TodayDashboard() {
  const [review, setReview] = useState({ loading: true, data: null, error: null });
  const [reviewKey, setReviewKey] = useState(0);
  const [unread, setUnread] = useState({ loading: true, items: [], error: null });
  const [unreadKey, setUnreadKey] = useState(0);
  const [todayTasks, setTodayTasks] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [taskError, setTaskError] = useState(null);
  const reloadReview = useCallback(() => setReviewKey((key) => key + 1), []);
  const reloadUnread = useCallback(() => setUnreadKey((key) => key + 1), []);

  // Конец текущего дня фиксируется на время монтирования: порог отбора задач.
  const endOfDay = useMemo(() => {
    const boundary = new Date();
    boundary.setHours(23, 59, 59, 999);
    return boundary;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setReview((current) => ({ ...current, loading: true, error: null }));
    getWeeklyReview(controller.signal)
      .then((data) => setReview({ loading: false, data, error: null }))
      .catch((loadError) => {
        if (!isCancelled(loadError)) {
          setReview((current) => ({ ...current, loading: false, error: normalizeError(loadError) }));
        }
      });
    return () => controller.abort();
  }, [reviewKey]);

  useEffect(() => {
    const controller = new AbortController();
    setUnread((current) => ({ ...current, loading: true, error: null }));
    // Загрузка через Promise.resolve(): если модуль API подменён тестом без
    // listNotifications, синхронная ошибка превращается в отклонение и
    // показывается как обычная ошибка загрузки, а не падение страницы.
    Promise.resolve()
      .then(() => listNotifications({ unreadOnly: true, limit: UNREAD_LIMIT, offset: 0 }, controller.signal))
      .then((page) => setUnread({ loading: false, items: page.items, error: null }))
      .catch((loadError) => {
        if (!isCancelled(loadError)) {
          setUnread((current) => ({ ...current, loading: false, error: normalizeError(loadError) }));
        }
      });
    return () => controller.abort();
  }, [unreadKey]);

  // Просроченные (dueDate < now) плюс наступившие до конца текущего дня,
  // по возрастанию срока; задачи со статусом done исключаются.
  // Ограничение формата C2: обзор отдаёт не более 20 задач в overdue и 20 в
  // dueSoon — при большем числе срочных задач панель показывает только срезы.
  useEffect(() => {
    if (!review.data) return;
    const overdue = (review.data.overdue ?? []).filter((task) => task.dueDate && task.status !== 'done');
    const dueToday = (review.data.dueSoon ?? []).filter(
      (task) => task.dueDate && task.status !== 'done' && new Date(task.dueDate) <= endOfDay,
    );
    setTodayTasks([...overdue, ...dueToday].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)));
  }, [review.data, endOfDay]);

  const toggleDone = useCallback(async (task) => {
    setTaskError(null);
    setBusyId(task.id);
    try {
      await patchTask(task.id, { status: 'done' });
      window.dispatchEvent(new CustomEvent(INBOX_UPDATED_EVENT));
      setTodayTasks((tasks) => tasks.filter((item) => item.id !== task.id));
      // Счётчики GTD на той же панели: задача ушла из своего списка в «Готово».
      // Срезы overdue/dueSoon тоже обновляются — иначе эффект панели пересоберёт
      // список из устаревших данных и вернёт задачу обратно.
      setReview((current) => {
        if (!current.data?.counts) return current;
        const counts = { ...current.data.counts };
        counts.done = (counts.done ?? 0) + 1;
        const from = task.status ?? 'inbox';
        if (from !== 'done') counts[from] = Math.max(0, (counts[from] ?? 0) - 1);
        const markDone = (list) => (list ?? []).map((item) => (item.id === task.id ? { ...item, status: 'done' } : item));
        return {
          ...current,
          data: { ...current.data, counts, overdue: markDone(current.data.overdue), dueSoon: markDone(current.data.dueSoon) },
        };
      });
    } catch (error) {
      setTaskError(normalizeError(error).message);
    } finally {
      setBusyId(null);
    }
  }, []);

  return (
    <div className="today-grid">
      <NotificationsCard loading={unread.loading} error={unread.error} items={unread.items} onRetry={reloadUnread} />
      <TodayTasksCard
        loading={review.loading}
        error={review.error}
        tasks={todayTasks}
        busyId={busyId}
        taskError={taskError}
        onRetry={reloadReview}
        onToggleDone={toggleDone}
      />
      {review.data && <GtdCountsCard counts={review.data.counts} />}
      {review.data && <ProjectsWithoutNextCard projects={review.data.projectsWithoutNext} />}
    </div>
  );
}

export default function HomePage() {
  const { status, user } = useAuth();

  if (status === 'authenticated') {
    return (
      <section>
        <div className="page-head">
          <h1>Сегодня</h1>
          <Link className="btn btn-primary" to="/tasks" data-testid="home-tasks-link">
            Все задачи
          </Link>
        </div>
        <p className="lead">Непрочитанные уведомления, задачи с наступившим сроком и обзор списков.</p>
        <TodayDashboard />
      </section>
    );
  }

  return (
    <section className="landing">
      <div className="hero">
        <div>
          <span className="eyebrow">
            <ListShape list="inbox" size={14} />
            Getting Things Done
          </span>
          <h1 className="hero-title">GTD Tasks</h1>
          <p className="hero-slogan">
            Ясная голова. Порядок <span className="hl">в делах</span>.
          </p>
          <p className="hero-text">
            Сервис планирования задач по методу GTD: входящие, контексты, сроки и напоминания. Всё, что нужно, чтобы
            делать, а не помнить.
          </p>
          <div className="hero-actions">
            <Link className="btn btn-primary btn-large" to="/login" data-testid="home-login">
              Войти
            </Link>
            <Link className="btn btn-large" to="/register" data-testid="home-register">
              Зарегистрироваться
            </Link>
          </div>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <span className="compo-shape circle" />
          <span className="compo-shape quarter" />
          <span className="compo-shape tri" />
          <div className="compo-card">
            <div className="compo-head">
              <i />
              <i />
              <i />
            </div>
            <div className="compo-title">
              <b>3</b>
              Сегодня
            </div>
            <div className="compo-row is-overdue">
              <span className="compo-check" />
              <span className="compo-text">Сдать отчёт по лабораторной</span>
              <span className="compo-tag">18:00</span>
            </div>
            <div className="compo-row">
              <span className="compo-check" />
              <span className="compo-text">Позвонить научному руководителю</span>
              <span className="compo-tag">@звонки</span>
            </div>
            <div className="compo-row">
              <span className="compo-check" />
              <span className="compo-text">Написать раздел о серверной части</span>
              <span className="compo-tag">@компьютер</span>
            </div>
            <div className="compo-row is-done">
              <span className="compo-check">
                <Check className="icon-sm" />
              </span>
              <span className="compo-text">Утвердить тему курсового</span>
            </div>
            <span className="compo-chip">
              <i />
              Напоминание · 19:00
            </span>
          </div>
        </div>
      </div>

      <div className="features">
        <article className="feature">
          <span className="feature-icon feature-icon--circle">
            <Inbox className="icon-lg" />
          </span>
          <h3>Входящие</h3>
          <p>Собирайте всё в одно место и разбирайте одним касанием: следующее действие, проект, контекст или «когда-нибудь».</p>
        </article>
        <article className="feature">
          <span className="feature-icon feature-icon--square">
            <AtSign className="icon-lg" />
          </span>
          <h3>Контексты</h3>
          <p>«@дом», «@офис», «@звонки»: выбирайте дела по месту и инструменту, а не по длинному списку.</p>
        </article>
        <article className="feature">
          <span className="feature-icon feature-icon--diamond">
            <BellRing className="icon-lg" />
          </span>
          <h3>Напоминания</h3>
          <p>Сроки и напоминания приходят в ленту уведомлений и письмом — ничего не теряется.</p>
        </article>
      </div>

      <div className="steps">
        <div className="step">
          <span className="step-num">1</span>
          <h3>Соберите</h3>
          <p>Любая мысль и задача сразу попадает во входящие — голова остаётся свободной.</p>
        </div>
        <div className="step">
          <span className="step-num">2</span>
          <h3>Проясните</h3>
          <p>Что это? Следующее действие, проект или «когда-нибудь» — решение занимает секунды.</p>
        </div>
        <div className="step">
          <span className="step-num">3</span>
          <h3>Организуйте</h3>
          <p>Контексты и проекты раскладывают задачи по полкам: где и в рамках чего делать.</p>
        </div>
        <div className="step">
          <span className="step-num">4</span>
          <h3>Сверьтесь</h3>
          <p>Еженедельный обзор показывает просроченное, застрявшее и проекты без следующего шага.</p>
        </div>
      </div>

      <section className="landing-cta">
        <h2>Начните с чистого листа</h2>
        <p>Регистрация занимает минуту: демо-данные не нужны — первое действие можно добавить сразу.</p>
        <Link className="btn btn-large" to="/register">
          Создать аккаунт
        </Link>
      </section>
      <p className="landing-foot">GTD Tasks · курсовой проект · БГУИР, кафедра ИТАС</p>
    </section>
  );
}
