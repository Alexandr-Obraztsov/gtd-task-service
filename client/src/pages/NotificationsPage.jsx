import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteNotification, listNotifications, markAllRead, markRead } from '../api/notifications';
import { isCancelled, normalizeError } from '../api/errors';
import { ConfirmDialog } from '../components/ConfirmDialog';
import PreferencesForm from '../components/PreferencesForm';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { NOTIFICATIONS_UPDATED_EVENT } from '../hooks/useNotifications';
import { formatDate } from '../utils/format';
import './NotificationsPage.css';

const PAGE_SIZE = 20;

const TYPE_LABELS = { reminder: 'Напоминание', due: 'Срок' };

// Лента уведомлений и настройки: переключатель «Все»/«Непрочитанные», порция 20
// с кнопкой «Ещё», отметка «Прочитано», «Прочитать все», удаление через
// ConfirmDialog и «Открыть задачу» для уведомлений с taskId. Ниже — настройки
// напоминаний письмом (PreferencesForm).
export default function NotificationsPage() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [state, setState] = useState({ loading: true, items: [], total: 0, unreadCount: 0, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [deleting, setDeleting] = useState(null); // уведомление, ожидающее подтверждения удаления

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    // Загрузка через Promise.resolve(): если модуль API подменён тестом без
    // listNotifications, синхронная ошибка превращается в отклонение и
    // показывается как обычная ошибка загрузки, а не падение страницы.
    Promise.resolve()
      .then(() => listNotifications({ unreadOnly, limit: PAGE_SIZE, offset: page * PAGE_SIZE }, controller.signal))
      .then((data) => {
        if (controller.signal.aborted) return;
        setState((current) => ({
          loading: false,
          error: null,
          // «Ещё» догружает следующую порцию к уже показанным уведомлениям.
          items: page > 0 ? [...current.items, ...data.items] : data.items,
          total: data.total,
          unreadCount: data.unreadCount,
        }));
      })
      .catch((loadError) => {
        if (controller.signal.aborted || isCancelled(loadError)) return;
        setState((current) => ({ ...current, loading: false, error: normalizeError(loadError) }));
      });
    return () => controller.abort();
  }, [unreadOnly, page, reloadKey]);

  // После удаления последнего уведомления на текущей странице возвращаемся на предыдущую.
  useEffect(() => {
    if (!state.loading && state.error === null && state.items.length === 0 && page > 0) {
      setPage((current) => current - 1);
    }
  }, [state.loading, state.error, state.items.length, page]);

  const reload = () => setReloadKey((key) => key + 1);

  function switchFilter(nextUnreadOnly) {
    setUnreadOnly(nextUnreadOnly);
    setPage(0);
  }

  async function handleRead(notification) {
    setActionError(null);
    setBusyId(notification.id);
    try {
      const updated = await markRead(notification.id);
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
      setState((current) => ({
        ...current,
        // В фильтре «Непрочитанные» прочитанное уходит из списка, в «Все» — обновляется на месте.
        items: unreadOnly
          ? current.items.filter((item) => item.id !== updated.id)
          : current.items.map((item) => (item.id === updated.id ? updated : item)),
        total: unreadOnly ? Math.max(0, current.total - 1) : current.total,
        unreadCount: Math.max(0, current.unreadCount - 1),
      }));
    } catch (error) {
      setActionError(normalizeError(error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleReadAll() {
    setActionError(null);
    try {
      await markAllRead();
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
      reload();
    } catch (error) {
      setActionError(normalizeError(error).message);
    }
  }

  async function handleDelete(notification) {
    setActionError(null);
    try {
      await deleteNotification(notification.id);
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
      setState((current) => ({
        ...current,
        items: current.items.filter((item) => item.id !== notification.id),
        total: Math.max(0, current.total - 1),
        unreadCount: notification.readAt ? current.unreadCount : Math.max(0, current.unreadCount - 1),
      }));
    } catch (error) {
      setActionError(normalizeError(error).message);
    }
  }

  const canLoadMore = !state.loading && state.error === null && state.items.length < state.total;

  return (
    <section data-testid="notifications-root">
      <div className="page-head">
        <h1>Уведомления</h1>
        <span className="notifications-total" data-testid="notifications-total">
          Всего: {state.total} · непрочитанных: {state.unreadCount}
        </span>
      </div>

      <div className="notifications-filters">
        <button
          type="button"
          className={`btn btn-small${unreadOnly ? '' : ' is-active'}`}
          aria-pressed={!unreadOnly}
          onClick={() => switchFilter(false)}
          data-testid="notifications-filter-all"
        >
          Все
        </button>
        <button
          type="button"
          className={`btn btn-small${unreadOnly ? ' is-active' : ''}`}
          aria-pressed={unreadOnly}
          onClick={() => switchFilter(true)}
          data-testid="notifications-filter-unread"
        >
          Непрочитанные
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={state.unreadCount === 0 || state.loading}
          onClick={handleReadAll}
          data-testid="notifications-read-all"
        >
          Прочитать все
        </button>
        <button type="button" className="btn btn-small" disabled={state.loading} onClick={reload} data-testid="notifications-refresh">
          Обновить
        </button>
      </div>

      {actionError && (
        <div className="state state-error" role="alert" data-testid="notifications-action-error">
          <span>{actionError}</span>
          <button type="button" className="btn btn-small" onClick={() => setActionError(null)} data-testid="notifications-action-error-dismiss">
            Закрыть
          </button>
        </div>
      )}

      {state.error ? (
        <ErrorMessage error={state.error} onRetry={reload} />
      ) : state.loading && state.items.length === 0 ? (
        <Spinner label="Загружаем уведомления…" />
      ) : state.items.length === 0 ? (
        <EmptyState
          title={unreadOnly ? 'Непрочитанных уведомлений нет' : 'Уведомлений нет'}
          hint="Напоминания и наступившие сроки появляются здесь автоматически."
        />
      ) : (
        <ul className="notification-list">
          {state.items.map((notification) => (
            <li
              key={notification.id}
              className={`notification-item${notification.readAt ? '' : ' is-unread'}`}
              data-testid="notifications-item"
            >
              <div className="notification-main">
                <div className="notification-meta">
                  <span className={`badge badge-${notification.type}`} data-testid="notifications-item-type">
                    {TYPE_LABELS[notification.type] ?? notification.type}
                  </span>
                  <span data-testid="notifications-item-date">{formatDate(notification.createdAt)}</span>
                  {!notification.readAt && (
                    <span className="notification-unread" data-testid="notifications-item-unread">
                      не прочитано
                    </span>
                  )}
                </div>
                <span className="notification-title" data-testid="notifications-item-title">
                  {notification.title}
                </span>
                <span className="notification-message" data-testid="notifications-item-message">
                  {notification.message}
                </span>
              </div>
              <div className="notification-actions">
                {notification.taskId && (
                  <Link className="btn btn-small" to={`/tasks/${notification.taskId}`} data-testid="notifications-item-open">
                    Открыть задачу
                  </Link>
                )}
                {!notification.readAt && (
                  <button
                    type="button"
                    className="btn btn-small"
                    disabled={busyId === notification.id}
                    onClick={() => handleRead(notification)}
                    data-testid="notifications-item-read"
                  >
                    Прочитано
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger btn-small"
                  disabled={busyId === notification.id}
                  onClick={() => setDeleting(notification)}
                  data-testid="notifications-item-delete"
                >
                  Удалить
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {canLoadMore && (
        <div className="pager">
          <button type="button" className="btn" onClick={() => setPage((current) => current + 1)} data-testid="notifications-more">
            Ещё
          </button>
        </div>
      )}

      <h2>Настройки</h2>
      <PreferencesForm />

      {deleting && (
        <ConfirmDialog
          title="Удалить уведомление?"
          message={`Уведомление «${deleting.title}» будет удалено.`}
          confirmLabel="Удалить"
          onConfirm={() => {
            const target = deleting;
            setDeleting(null);
            handleDelete(target);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
