import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Check, Lock, Mail } from 'lucide-react';
import { fieldErrors, normalizeError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';

export default function LoginPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to="/tasks" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await login(form.email.trim(), form.password);
      navigate(location.state?.from ?? '/tasks', { replace: true });
    } catch (caught) {
      setError(normalizeError(caught));
      setPending(false);
    }
  }

  const errors = error ? fieldErrors(error) : {};
  const sessionExpired = Boolean(location.state?.sessionExpired);
  return (
    <div className="auth-page">
      <span className="auth-deco q" aria-hidden="true" />
      <span className="auth-deco c" aria-hidden="true" />
      <span className="auth-deco t" aria-hidden="true" />
      <span className="auth-deco s" aria-hidden="true" />
      <form className="auth-card" onSubmit={handleSubmit} data-testid="login-form">
        <div className="auth-logo">
          <span className="brand-mark">
            <Check className="icon" />
          </span>
        </div>
        <h1 className="auth-title">Вход</h1>
        <p className="auth-sub">С возвращением! Продолжим наводить порядок в делах.</p>
        <div className="auth-form">
          {sessionExpired && (
            <div className="alert alert-error auth-alert" role="alert" data-testid="login-session-expired">
              Сессия истекла. Войдите снова.
            </div>
          )}
          <label className="auth-field">
            <span className="auth-label">Email</span>
            <span className="auth-control">
              <input
                type="email"
                autoComplete="username"
                required
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                data-testid="login-email"
              />
              <Mail className="icon" aria-hidden="true" />
            </span>
            {errors.email && <span className="field-error">{errors.email}</span>}
          </label>
          <label className="auth-field">
            <span className="auth-label">Пароль</span>
            <span className="auth-control">
              <input
                type="password"
                autoComplete="current-password"
                required
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                data-testid="login-password"
              />
              <Lock className="icon" aria-hidden="true" />
            </span>
            {errors.password && <span className="field-error">{errors.password}</span>}
          </label>
          {error && (
            <div className="alert alert-error auth-alert" role="alert" data-testid="error-message">
              {error.message}
            </div>
          )}
          <button type="submit" className="btn btn-primary auth-submit" disabled={pending} data-testid="login-submit">
            {pending ? 'Вход…' : 'Войти'}
          </button>
        </div>
        <p className="auth-alt">
          Нет аккаунта?{' '}
          <Link to="/register" data-testid="login-register-link">
            Зарегистрироваться
          </Link>
        </p>
      </form>
    </div>
  );
}
