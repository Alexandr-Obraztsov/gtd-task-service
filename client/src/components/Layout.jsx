import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, Check, LogOut, Menu } from 'lucide-react';
import ListShape from './Shapes';
import { useAuth } from '../auth/AuthContext';
import NotificationCenter from './NotificationCenter';
import { Spinner } from './Feedback';
import { listTasks } from '../api/tasks';
import { isCancelled } from '../api/errors';
import { INBOX_UPDATED_EVENT } from '../hooks/useInbox';

const TODAY_LABEL = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(
  new Date(),
);

// Активный пункт подсвечивается с учётом query-параметров: ссылки
// «/tasks?status=next» и «/tasks» активны только при совпадении фильтра.
// queryKeyWithoutValue — ключ, при непустом значении которого пункт без
// запроса не активен («Все задачи» уступает подсветку выбранному пресету).
function NavItem({ to, testid, queryKeyWithoutValue, tone, shape, label, count, countTestid }) {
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
    <NavLink
      to={to}
      className={() => `nav-link ${tone} ${active ? 'active' : ''}`.trim()}
      data-testid={testid}
      title={label}
    >
      <ListShape list={shape} />
      <span className="nav-label">{label}</span>
      {count > 0 && (
        <span className="nav-counter" data-testid={countTestid}>
          {count}
        </span>
      )}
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
    const load = (event) => {
      if (typeof event?.detail?.total === 'number') {
        setTotal(event.detail.total);
        if (event.detail.optimistic) return;
      }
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

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <Check className="icon" />
    </span>
  );
}

export default function Layout() {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inboxTotal = useInboxTotal(status);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // Мобильное меню закрывается при переходе и по Escape; панель действий получает тень после прокрутки.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const authenticated = status === 'authenticated';
  const canManageUsers = user?.role === 'moderator' || user?.role === 'admin';
  const initial = user?.email ? user.email.charAt(0) : '?';

  if (!authenticated) {
    return (
      <div className="app app--anon">
        <header className="topbar">
          <Link to="/" className="brand" data-testid="layout-brand">
            <BrandMark />
            <span className="brand-text">GTD Tasks</span>
          </Link>
          <nav aria-label="Основная навигация" className="topbar-actions">
            <Link to="/login" className="btn btn-ghost btn-small" data-testid="layout-nav-login">
              Вход
            </Link>
            <Link to="/register" className="btn btn-primary btn-small" data-testid="layout-nav-register">
              Регистрация
            </Link>
          </nav>
        </header>
        <main className="content content--anon">
          <Suspense fallback={<Spinner label="Загружаем страницу…" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    );
  }

  return (
    <div className={`app${menuOpen ? ' sidebar-open' : ''}`}>
      <span className="deco deco-quarter" aria-hidden="true" />
      <aside className="sidebar">
        <Link to="/" className="brand" data-testid="layout-brand">
          <BrandMark />
          <span className="brand-text">GTD Tasks</span>
        </Link>
        <nav aria-label="Основная навигация">
          <div className="nav-group section-title">Обзор</div>
          <NavItem to="/" testid="layout-nav-home" tone="nav-today" shape="today" label="Сегодня" />
          <NavItem
            to="/inbox"
            testid="layout-nav-inbox"
            tone="nav-inbox"
            shape="inbox"
            label="Входящие"
            count={inboxTotal}
            countTestid="layout-inbox-count"
          />
          <NavItem to="/tasks?status=next" testid="layout-nav-next" tone="nav-next" shape="next" label="Следующие" />
          <NavItem
            to="/tasks?status=scheduled"
            testid="layout-nav-scheduled"
            tone="nav-scheduled"
            shape="scheduled"
            label="Запланировано"
          />
          <NavItem to="/tasks?status=waiting" testid="layout-nav-waiting" tone="nav-waiting" shape="waiting" label="Жду" />
          <NavItem to="/tasks?status=someday" testid="layout-nav-someday" tone="nav-someday" shape="someday" label="Когда-нибудь" />
          <NavItem to="/tasks?status=done" testid="layout-nav-done" tone="nav-done" shape="done" label="Готово" />
          <NavItem
            to="/tasks"
            testid="layout-nav-tasks"
            queryKeyWithoutValue="status"
            tone="nav-tasks"
            shape="all"
            label="Все задачи"
          />
          <div className="nav-group section-title">Управление</div>
          <NavItem to="/contexts" testid="layout-nav-contexts" tone="nav-contexts" shape="contexts" label="Контексты" />
          <NavItem to="/projects" testid="layout-nav-projects" tone="nav-projects" shape="projects" label="Проекты" />
          <NavItem to="/review" testid="layout-nav-review" tone="nav-review" shape="review" label="Обзор недели" />
          {canManageUsers && (
            <NavItem to="/users" testid="layout-nav-users" tone="nav-users" shape="users" label="Пользователи" />
          )}
        </nav>
        <div className="sidebar-footer">
          <div className="user-chip" data-testid="layout-user-chip">
            <span className="avatar" aria-hidden="true">
              {initial}
            </span>
            <span className="user-chip-text">
              <span className="user-email">{user.email}</span>
              <span className="user-sep" aria-hidden="true">
                {' · '}
              </span>
              <span className="user-role">{user.role}</span>
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={handleLogout}
            title="Выйти"
            aria-label="Выйти"
            data-testid="layout-logout"
          >
            <LogOut className="icon" />
          </button>
        </div>
      </aside>
      <div className="sidebar-backdrop" aria-hidden="true" onClick={() => setMenuOpen(false)} />
      <div className="main">
        <header className={`topbar${scrolled ? ' is-scrolled' : ''}`}>
          <button
            type="button"
            className="btn btn-ghost btn-icon menu-btn"
            aria-label="Открыть меню"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
            data-testid="layout-menu"
          >
            <Menu className="icon" />
          </button>
          <div className="topbar-date">
            <CalendarDays className="icon-sm" />
            <span>
              {TODAY_LABEL.charAt(0).toUpperCase()}
              {TODAY_LABEL.slice(1)}
            </span>
          </div>
          <span className="topbar-mark" aria-hidden="true">
            <i className="mark-circle" />
            <i className="mark-triangle" />
            <i className="mark-square" />
          </span>
          <div className="topbar-actions">
            <NotificationCenter />
          </div>
        </header>
        <main className="content">
          <Suspense fallback={<Spinner label="Загружаем страницу…" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
