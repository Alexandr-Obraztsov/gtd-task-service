import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { fieldErrors, normalizeError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { Check, Lock, Mail } from 'lucide-react';

const PASSWORD_ERROR = 'Пароль должен содержать 8–72 символа, букву, цифру и спецсимвол';

// Клиентская проверка сложности: те же правила, что требует сервер.
function isValidPassword(password) {
  if (password.length < 8 || password.length > 72) return false;
  if (!/[A-Za-zА-Яа-яЁё]/.test(password)) return false;
  if (!/\d/.test(password)) return false;
  if (!/[^A-Za-zА-Яа-яЁё0-9]/.test(password)) return false;
  return true;
}

export default function RegisterPage() {
  const { status, register, login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [passwordError, setPasswordError] = useState(null);
  const [loginFailed, setLoginFailed] = useState(false);
  const [pending, setPending] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to="/tasks" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setLoginFailed(false);
    if (!isValidPassword(form.password)) {
      setPasswordError(PASSWORD_ERROR);
      return;
    }
    setPasswordError(null);
    setPending(true);
    const email = form.email.trim();
    let registered = false;
    try {
      await register(email, form.password);
      registered = true;
      await login(email, form.password);
      navigate('/tasks', { replace: true });
    } catch (caught) {
      if (registered) {
        setLoginFailed(true); // аккаунт создан, но вход не удался: зовём на страницу входа
      } else {
        setError(normalizeError(caught));
      }
      setPending(false);
    }
  }

  function handlePasswordChange(event) {
    setForm({ ...form, password: event.target.value });
    setPasswordError(null);
  }

  const errors = error ? fieldErrors(error) : {};
  return (
    <div className="auth-page">
      <span className="auth-deco q" aria-hidden="true" />
      <span className="auth-deco c" aria-hidden="true" />
      <span className="auth-deco t" aria-hidden="true" />
      <span className="auth-deco s" aria-hidden="true" />
      <form className="auth-card" onSubmit={handleSubmit} data-testid="register-form">
        <div className="auth-logo">
          <span className="brand-mark">
            <Check className="icon" />
          </span>
        </div>
        <h1 className="auth-title">Регистрация</h1>
        <p className="auth-sub">Создайте аккаунт — входящие, контексты и напоминания уже ждут.</p>
        <div className="auth-form">
          <label className="auth-field">
            <span className="auth-label">Email</span>
            <span className="auth-control">
              <input
                type="email"
                autoComplete="username"
                required
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                data-testid="register-email"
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
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={form.password}
                onChange={handlePasswordChange}
                data-testid="register-password"
              />
              <Lock className="icon" aria-hidden="true" />
            </span>
            <span className="hint">8–72 символа: буква, цифра и спецсимвол</span>
            {passwordError && <span className="field-error">{passwordError}</span>}
            {errors.password && <span className="field-error">{errors.password}</span>}
          </label>
          {loginFailed && (
            <div className="alert alert-error auth-alert" role="alert" data-testid="register-login-failed">
              <div>
                <p>Аккаунт создан, но войти не удалось. Войдите на странице входа.</p>
                <Link to="/login" data-testid="register-login-failed-link">
                  Перейти на страницу входа
                </Link>
              </div>
            </div>
          )}
          {!loginFailed && error && (
            <div className="alert alert-error auth-alert" role="alert" data-testid="error-message">
              {error.message}
            </div>
          )}
          <button type="submit" className="btn btn-primary auth-submit" disabled={pending} data-testid="register-submit">
            {pending ? 'Создание…' : 'Создать аккаунт'}
          </button>
        </div>
        <p className="auth-alt">
          Уже есть аккаунт?{' '}
          <Link to="/login" data-testid="register-login-link">
            Войти
          </Link>
        </p>
      </form>
    </div>
  );
}
