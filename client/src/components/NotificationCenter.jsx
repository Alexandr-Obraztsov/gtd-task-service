import { NavLink } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useNotifications } from '../hooks/useNotifications';
// Стили колокольчика — в src/styles/shell.css (блок «Колокольчик уведомлений»).
import { PERMISSION_TEXTS, useDesktopNotifications } from '../hooks/useDesktopNotifications';

// Колокольчик в навигации: ссылка на /notifications со счётчиком непрочитанных.
// Счётчик опрашивается хуком useNotifications (раз в 30 с); при ошибке загрузки
// колокольчик остаётся рабочей ссылкой, просто без числа. Рядом — управление
// браузерными уведомлениями (useDesktopNotifications): состояние разрешения
// текстом и, пока оно «по умолчанию», кнопка запроса разрешения. При росте
// числа непрочитанных и разрешении granted показывается уведомление браузера.
export default function NotificationCenter() {
  const { unreadCount } = useNotifications();
  const { permission, requestPermission, supported } = useDesktopNotifications(unreadCount);
  return (
    <span className="notification-center">
      <NavLink to="/notifications" data-testid="notification-center-link" title="Уведомления">
        <Bell className="icon-lg" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="nav-counter" data-testid="notification-center-count">
            {unreadCount}
          </span>
        )}
      </NavLink>
      {supported && (
        <span className="desktop-notifications">
          <span className="hint" data-testid="notification-desktop-status">
            {PERMISSION_TEXTS[permission]}
          </span>
          {permission === 'default' && (
            <button
              type="button"
              className="btn btn-small"
              onClick={requestPermission}
              data-testid="notification-desktop-enable"
            >
              Включить уведомления браузера
            </button>
          )}
        </span>
      )}
    </span>
  );
}
