import { Suspense } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Spinner } from './Feedback';

export default function Layout() {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand" data-testid="layout-brand">
          GTD Tasks
        </Link>
        <nav aria-label="Основная навигация">
          <NavLink to="/" end data-testid="layout-nav-home">
            Главная
          </NavLink>
          {status === 'authenticated' && (
            <NavLink to="/tasks" data-testid="layout-nav-tasks">
              Задачи
            </NavLink>
          )}
        </nav>
        <div className="topbar-user">
          {status === 'authenticated' && (
            <>
              <span className="user-chip">
                {user.email} · {user.role}
              </span>
              <button type="button" className="btn btn-small" onClick={handleLogout} data-testid="layout-logout">
                Выйти
              </button>
            </>
          )}
          {status === 'anonymous' && (
            <>
              <NavLink to="/login" data-testid="layout-nav-login">
                Вход
              </NavLink>
              <NavLink to="/register" data-testid="layout-nav-register">
                Регистрация
              </NavLink>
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
