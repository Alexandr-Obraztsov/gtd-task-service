import { useCallback, useEffect, useRef, useState } from 'react';

// Тексты состояний разрешения браузерных уведомлений (требование C4):
// «по умолчанию», «разрешено», «запрещено» отражаются текстом в интерфейсе.
export const PERMISSION_TEXTS = Object.freeze({
  default: 'Уведомления браузера: по умолчанию',
  granted: 'Уведомления браузера: разрешено',
  denied: 'Уведомления браузера: запрещено',
});

/**
 * Браузерные уведомления по числу непрочитанных.
 * Принимает текущий счётчик непрочитанных (из useNotifications) и:
 * - при росте счётчика и разрешении granted показывает уведомление браузера;
 * - даёт requestPermission() для запроса разрешения из состояния «по умолчанию»;
 * - отдаёт permission ('default' | 'granted' | 'denied') и supported
 *   (браузер без Notification API — состояния интерфейса не показываются).
 * Первая загрузка счётчика уведомление не создаёт: рост считается от
 * смонтировавшегося значения.
 */
export function useDesktopNotifications(unreadCount) {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [permission, setPermission] = useState(() => (supported ? Notification.permission : 'unsupported'));
  const previousCountRef = useRef(unreadCount);

  useEffect(() => {
    const previous = previousCountRef.current;
    previousCountRef.current = unreadCount;
    if (!supported || unreadCount <= previous || Notification.permission !== 'granted') return;
    try {
      new Notification('GTD Tasks', { body: `Непрочитанных уведомлений: ${unreadCount}` });
    } catch {
      // Показ блокирован браузером (небезопасный контекст и т.п.) — пропускаем.
    }
  }, [unreadCount, supported]);

  const requestPermission = useCallback(() => {
    if (!supported || Notification.permission !== 'default') return;
    Notification.requestPermission()
      .then((result) => setPermission(result))
      .catch(() => {
        // Запрос не удался (браузер прервал, страница без фокуса и т.п.) —
        // состояние остаётся «по умолчанию», пользователь может повторить.
      });
  }, [supported]);

  return { permission, requestPermission, supported };
}
