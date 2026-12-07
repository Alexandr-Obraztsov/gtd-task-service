// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders, mockAuthValue } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import LoginPage from './LoginPage';

function LoginFromMarker() {
  const location = useLocation();
  return <div>страница-входа: возврат на {String(location.state?.from)}</div>;
}

function renderLogin(route = '/login', auth = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<div>страница-регистрации</div>} />
      <Route path="/tasks" element={<div>страница-задач</div>} />
      <Route path="/tasks/7" element={<div>страница-задачи-7</div>} />
    </Routes>,
    { route, status: 'anonymous', ...auth },
  );
}

const VALID_ERROR = {
  response: {
    status: 400,
    data: { error: { code: 'VALIDATION_ERROR', message: 'Проверьте поля формы', details: [{ field: 'password', message: 'Неверный пароль' }] } },
  },
};

test('login-form — форма входа отображается', () => {
  renderLogin();
  expect(screen.getByTestId('login-form')).toBeInTheDocument();
});

test('login-email — принимает ввод', async () => {
  const user = userEvent.setup();
  renderLogin();
  await user.type(screen.getByTestId('login-email'), 'user@test.local');
  expect(screen.getByTestId('login-email')).toHaveValue('user@test.local');
});

test('login-password — принимает ввод', async () => {
  const user = userEvent.setup();
  renderLogin();
  await user.type(screen.getByTestId('login-password'), 'пароль-123');
  expect(screen.getByTestId('login-password')).toHaveValue('пароль-123');
});

test('login-submit — отправляет введённые email и пароль в login', async () => {
  const user = userEvent.setup();
  renderLogin();
  mockAuthValue.login.mockResolvedValueOnce({ id: 1 });
  await user.type(screen.getByTestId('login-email'), 'user@test.local');
  await user.type(screen.getByTestId('login-password'), 'пароль-123');
  await user.click(screen.getByTestId('login-submit'));
  expect(mockAuthValue.login).toHaveBeenCalledTimes(1);
  expect(mockAuthValue.login).toHaveBeenCalledWith('user@test.local', 'пароль-123');
});

test('login-submit — email обрезается по краям перед отправкой', async () => {
  const user = userEvent.setup();
  renderLogin();
  mockAuthValue.login.mockResolvedValueOnce({ id: 1 });
  await user.type(screen.getByTestId('login-email'), '  user@test.local  ');
  await user.type(screen.getByTestId('login-password'), 'пароль-123');
  await user.click(screen.getByTestId('login-submit'));
  expect(mockAuthValue.login).toHaveBeenCalledWith('user@test.local', 'пароль-123');
});

test('login-submit — во время запроса текст «Вход…» и кнопка недоступна', async () => {
  const user = userEvent.setup();
  renderLogin();
  mockAuthValue.login.mockReturnValueOnce(new Promise(() => {}));
  await user.type(screen.getByTestId('login-email'), 'user@test.local');
  await user.type(screen.getByTestId('login-password'), 'пароль-123');
  await user.click(screen.getByTestId('login-submit'));
  const button = screen.getByTestId('login-submit');
  expect(button).toHaveTextContent('Вход…');
  expect(button).toBeDisabled();
});

test('login-submit — ошибка входа показывает сообщение и возвращает кнопку', async () => {
  const user = userEvent.setup();
  renderLogin();
  mockAuthValue.login.mockRejectedValueOnce(new Error('сеть недоступна'));
  await user.type(screen.getByTestId('login-email'), 'user@test.local');
  await user.type(screen.getByTestId('login-password'), 'пароль-123');
  await user.click(screen.getByTestId('login-submit'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером. Проверьте подключение.');
  expect(screen.getByTestId('login-submit')).toBeEnabled();
  expect(screen.getByTestId('login-submit')).toHaveTextContent('Войти');
});

test('login-submit — ошибка сервера показывает и общее сообщение, и ошибку поля', async () => {
  const user = userEvent.setup();
  renderLogin();
  mockAuthValue.login.mockRejectedValueOnce(VALID_ERROR);
  await user.type(screen.getByTestId('login-email'), 'user@test.local');
  await user.type(screen.getByTestId('login-password'), 'неверно');
  await user.click(screen.getByTestId('login-submit'));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Проверьте поля формы');
  expect(screen.getByText('Неверный пароль')).toBeInTheDocument();
});

test('login-submit — после успешного входа переход на «/tasks»', async () => {
  const user = userEvent.setup();
  renderLogin();
  mockAuthValue.login.mockResolvedValueOnce({ id: 1 });
  await user.type(screen.getByTestId('login-email'), 'user@test.local');
  await user.type(screen.getByTestId('login-password'), 'пароль-123');
  await user.click(screen.getByTestId('login-submit'));
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('после входа возврат на страницу, откуда пришёл запрос (state.from)', async () => {
  const user = userEvent.setup();
  renderLogin([{ pathname: '/login', state: { from: '/tasks/7' } }]);
  mockAuthValue.login.mockResolvedValueOnce({ id: 1 });
  await user.type(screen.getByTestId('login-email'), 'user@test.local');
  await user.type(screen.getByTestId('login-password'), 'пароль-123');
  await user.click(screen.getByTestId('login-submit'));
  expect(await screen.findByText('страница-задачи-7')).toBeInTheDocument();
});

test('login-register-link — ведёт на страницу регистрации', async () => {
  const user = userEvent.setup();
  renderLogin();
  await user.click(screen.getByTestId('login-register-link'));
  expect(await screen.findByText('страница-регистрации')).toBeInTheDocument();
});

test('авторизованного переводит на «/tasks», форма не показывается', () => {
  renderLogin('/login', { status: 'authenticated' }); // рендер по умолчанию — anonymous
  expect(screen.getByText('страница-задач')).toBeInTheDocument();
  expect(screen.queryByTestId('login-form')).not.toBeInTheDocument();
});

test('анонимному показывается заголовок «Вход»', () => {
  renderLogin();
  expect(screen.getByRole('heading', { level: 1, name: 'Вход' })).toBeInTheDocument();
});

test('после истечения сеанса показывается «Сессия истекла. Войдите снова.»', () => {
  renderLogin([{ pathname: '/login', state: { from: '/tasks', sessionExpired: true } }]);
  const notice = screen.getByTestId('login-session-expired');
  expect(notice).toHaveAttribute('role', 'alert');
  expect(notice).toHaveTextContent('Сессия истекла. Войдите снова.');
});

test('без истечения сеанса сообщение о сессии не показывается', () => {
  renderLogin();
  expect(screen.queryByTestId('login-session-expired')).not.toBeInTheDocument();
});
