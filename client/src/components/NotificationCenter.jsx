import { NavLink } from 'react-router-dom';
import { useNotifications } from '../hooks/useNotifications';

// Колокольчик в навигации: ссылка на /notifications со счётчиком непрочитанных.
// Счётчик опрашивается хуком useNotifications (раз в 30 с); при ошибке загрузки
// колокольчик остаётся рабочей ссылкой, просто без числа.
export default function NotificationCenter() {
  const { unreadCount } = useNotifications();
  return (
    <NavLink to="/notifications" data-testid="notification-center-link" title="Уведомления">
      🔔
      {unreadCount > 0 && (
        <span className="nav-counter" data-testid="notification-center-count">
          {unreadCount}
        </span>
      )}
    </NavLink>
  );
}
