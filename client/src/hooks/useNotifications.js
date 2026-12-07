import { useEffect, useState } from 'react';
import { getUnreadCount } from '../api/notifications';
import { isCancelled, normalizeError } from '../api/errors';

const POLL_INTERVAL_MS = 30000;
export const NOTIFICATIONS_UPDATED_EVENT = 'gtd:notifications-updated';

// Polling счётчика непрочитанных уведомлений: опрос getUnreadCount() раз в 30 с,
// пока вкладка видима; при уходе со страницы таймер и незавершённый запрос
// отменяются, а рост счётчика подхватывает useDesktopNotifications.
export function useNotifications() {
  const [state, setState] = useState({ loading: true, unreadCount: 0, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let controller = new AbortController();

    function load() {
      controller.abort();
      controller = new AbortController();
      getUnreadCount(controller.signal)
        .then((data) => setState({ loading: false, unreadCount: data.unreadCount, error: null }))
        .catch((error) => {
          if (!isCancelled(error)) {
            setState((current) => ({ ...current, loading: false, error: normalizeError(error) }));
          }
        });
    }

    load();
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, load);
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, POLL_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, load);
      controller.abort();
    };
  }, [reloadKey]);

  return { ...state, reload: () => setReloadKey((key) => key + 1) };
}
