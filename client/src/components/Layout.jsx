import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import NotificationCenter from './NotificationCenter';
import { Spinner } from './Feedback';
import { listTasks } from '../api/tasks';
import { isCancelled } from '../api/errors';
import { INBOX_UPDATED_EVENT } from '../hooks/useInbox';

// Активный пункт подсвечивается с учётом query-параметров: ссылки
// «/tasks?status=next» и «/tasks» активны только при совпадении фильтра.
// queryKeyWithoutValue — ключ, при непустом значении которого пункт без
// запроса не активен («Все задачи» уступает подсветку выбранному пресету).
function NavItem({ to, testid, queryKeyWithoutValue, children }) {
  const { pathname, search } = useLocation();
  const [toPath, toQuery] = to.split('?');
  let active;
  if (toQuery !== undefined) {
    const params = new URLSearchParams(search);
    const expected = new URLSearchParams(toQuery);
    active = pathname === toPath && [...expected.keys()].every((key) => params.get(key) === expected.get(key));
  } else if (toPath === '/') {
    active = pathname === '/';
  } else {
    active = pathname === toPath || pathname.startsWith(`${toPath}/`);
    if (queryKeyWithoutValue && new URLSearchParams(search).get(queryKeyWithoutValue)) {
      active = false;
    }
  }
  // className передаётся функцией: строкой NavLink сам добавил бы «active»
  // по совпадению пути, игнорируя query-параметры.
  return (
    <NavLink to={to} className={() => (active ? 'active' : '')} data-testid={testid}>
      {children}
    </NavLink>
  );
}

// Счётчик входящих: GET /tasks?status=inbox&limit=1, берём только total.
// Перечитывается при смене страницы (location.pathname) и по событию разбора
// входящих (INBOX_UPDATED_EVENT из useInbox) — как колокольчик, он не устаревает
// до перезагрузки, только у колокольчика опрос по таймеру, а здесь — по событиям.
function useInboxTotal(status) {
  const [total, setTotal] = useState(null);
  const { pathname } = useLocation();
  useEffect(() => {
    if (status !== 'authenticated') {
      setTotal(null);
      return undefined;
    }
    let controller;
    const load = () => {
      controller?.abort(); // предыдущий запрос отменяется, его ответ игнорируется
      controller = new AbortController();
      listTasks({ status: 'inbox', limit: 1 }, controller.signal)
        .then((page) => setTotal(page.total))
        .catch((error) => {
          if (!isCancelled(error)) setTotal(null);
        });
    };
    load();
    window.addEventListener(INBOX_UPDATED_EVENT, load);
    return () => {
      controller?.abort();
      window.removeEventListener(INBOX_UPDATED_EVENT, load);
    };
  }, [status, pathname]);
  return total;
}

export default function Layout() {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const inboxTotal = useInboxTotal(status);

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const canManageUsers = user?.role === 'moderator' || user?.role === 'admin';

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand" data-testid="layout-brand">
          GTD Tasks
        </Link>
        <nav aria-label="Основная навигация">
          <NavItem to="/" testid="layout-nav-home">
            Сегодня
          </NavItem>
          {status === 'authenticated' && (
            <>
              <NavItem to="/inbox" testid="layout-nav-inbox">
                Входящие
                {inboxTotal > 0 && (
                  <span className="nav-counter" data-testid="layout-inbox-count">
                    {inboxTotal}
                  </span>
                )}
              </NavItem>
              <NavItem to="/tasks?status=next" testid="layout-nav-next">
                Следующие
              </NavItem>
              <NavItem to="/tasks?status=scheduled" testid="layout-nav-scheduled">
                Запланировано
              </NavItem>
              <NavItem to="/tasks?status=waiting" testid="layout-nav-waiting">
                Жду
              </NavItem>
              <NavItem to="/tasks?status=someday" testid="layout-nav-someday">
                Когда-нибудь
              </NavItem>
              <NavItem to="/tasks?status=done" testid="layout-nav-done">
                Готово
              </NavItem>
              <NavItem to="/tasks" testid="layout-nav-tasks" queryKeyWithoutValue="status">
                Все задачи
              </NavItem>
              <NavItem to="/contexts" testid="layout-nav-contexts">
                Контексты
              </NavItem>
              <NavItem to="/projects" testid="layout-nav-projects">
                Проекты
              </NavItem>
              <NavItem to="/review" testid="layout-nav-review">
                Обзор недели
              </NavItem>
              <NotificationCenter />
              {canManageUsers && (
                <NavItem to="/users" testid="layout-nav-users">
                  Пользователи
                </NavItem>
              )}
            </>
          )}
        </nav>
        <div className="topbar-user">
          {status === 'authenticated' && (
            <>
              <span className="user-chip" data-testid="layout-user-chip">
                {user.email} · {user.role}
              </span>
              <button type="button" className="btn btn-small" onClick={handleLogout} data-testid="layout-logout">
                Выйти
              </button>
            </>
          )}
          {status === 'anonymous' && (
            <>
              <NavItem to="/login" testid="layout-nav-login">
                Вход
              </NavItem>
              <NavItem to="/register" testid="layout-nav-register">
                Регистрация
              </NavItem>
            </>
          )}
        </div>
      </header>
      <main className="content">
        <Suspense fallback={<Spinner label="Загружаем страницу…" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
