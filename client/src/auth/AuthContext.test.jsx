// Тест реального AuthProvider (без подмены контекста из test/render):
// истечение сеанса помечается флагом expired и доходит до /login.
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  restoreSession: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  updatePreferences: vi.fn(),
  setSessionExpiredHandler: vi.fn(),
}));

vi.mock('../api/auth', () => ({ restoreSession: mocks.restoreSession, login: mocks.login, register: mocks.register, logout: mocks.logout, updatePreferences: mocks.updatePreferences }));
vi.mock('../api/http', () => ({ setSessionExpiredHandler: mocks.setSessionExpiredHandler }));

import { AuthProvider, useAuth } from './AuthContext';
import ProtectedRoute from '../components/ProtectedRoute';
import LoginPage from '../pages/LoginPage';

function Probe() {
  const { status, user, expired } = useAuth();
  return <div data-testid="probe">{JSON.stringify({ status, email: user?.email ?? null, expired })}</div>;
}

function renderAuth({ withLoginRoute = false } = {}) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/secret']}>
        <Routes>
          {/* Probe — вне ProtectedRoute: анонимный статус не должен уводить её с маршрута. */}
          {withLoginRoute ? (
            <Route element={<ProtectedRoute />}>
              <Route path="/secret" element={<div>секретная-страница</div>} />
            </Route>
          ) : (
            <Route path="/secret" element={<Probe />} />
          )}
          <Route path="/login" element={withLoginRoute ? <LoginPage /> : <div>страница-входа</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

// Обработчик истечения сеанса, который AuthProvider передаёт в http-перехватчик.
function expiredHandler() {
  expect(mocks.setSessionExpiredHandler).toHaveBeenCalled();
  return mocks.setSessionExpiredHandler.mock.calls.at(-1)[0];
}

beforeEach(() => {
  mocks.restoreSession.mockReset();
  mocks.login.mockReset();
  mocks.register.mockReset();
  mocks.logout.mockReset();
  mocks.updatePreferences.mockReset();
  mocks.setSessionExpiredHandler.mockReset();
});

test('восстановление сеанса: авторизован, флаг expired снят', async () => {
  mocks.restoreSession.mockResolvedValue({ id: 1, email: 'user@gtd.local', role: 'user' });
  renderAuth();
  await waitFor(() =>
    expect(screen.getByTestId('probe')).toHaveTextContent(JSON.stringify({ status: 'authenticated', email: 'user@gtd.local', expired: false })),
  );
  expect(mocks.setSessionExpiredHandler).toHaveBeenCalledTimes(1);
  expect(expiredHandler()).toBeInstanceOf(Function);
});

test('без сохранённого сеанса: аноним без флага expired', async () => {
  mocks.restoreSession.mockRejectedValue(new Error('нет cookie'));
  renderAuth();
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent(JSON.stringify({ status: 'anonymous', email: null, expired: false })));
});

test('обработчик истечения сеанса: аноним с expired=true', async () => {
  mocks.restoreSession.mockResolvedValue({ id: 1, email: 'user@gtd.local', role: 'user' });
  renderAuth();
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('"status":"authenticated"'));

  await act(async () => {
    expiredHandler()(); // так http-перехватчик сообщает о неудачном refresh
  });
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent(JSON.stringify({ status: 'anonymous', email: null, expired: true })));
});

test('истёкший сеанс приводит на /login с сообщением «Сессия истекла. Войдите снова.»', async () => {
  mocks.restoreSession.mockResolvedValue({ id: 1, email: 'user@gtd.local', role: 'user' });
  renderAuth({ withLoginRoute: true });
  await waitFor(() => expect(screen.getByText('секретная-страница')).toBeInTheDocument());

  await act(async () => {
    expiredHandler()();
  });
  expect(await screen.findByTestId('login-session-expired')).toHaveTextContent('Сессия истекла. Войдите снова.');
  expect(screen.getByTestId('login-form')).toBeInTheDocument();
});

test('updateUser отправляет PATCH /auth/me и заменяет пользователя в контексте', async () => {
  const user = userEvent.setup();
  mocks.restoreSession.mockResolvedValue({ id: 1, email: 'user@gtd.local', role: 'user', emailNotifications: true });
  mocks.updatePreferences.mockResolvedValue({ id: 1, email: 'user@gtd.local', role: 'user', emailNotifications: false });
  function SettingsProbe() {
    const { user: current, updateUser } = useAuth();
    return (
      <div>
        <span data-testid="probe">{JSON.stringify({ emailNotifications: current?.emailNotifications ?? null })}</span>
        <button type="button" onClick={() => updateUser({ emailNotifications: false })}>
          обновить
        </button>
      </div>
    );
  }
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route path="/settings" element={<SettingsProbe />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent(JSON.stringify({ emailNotifications: true })));

  await user.click(screen.getByRole('button', { name: 'обновить' }));
  expect(mocks.updatePreferences).toHaveBeenCalledTimes(1);
  expect(mocks.updatePreferences).toHaveBeenCalledWith({ emailNotifications: false });
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent(JSON.stringify({ emailNotifications: false })));
});
