// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders, mockAuthValue } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import RegisterPage from './RegisterPage';

function renderRegister(route = '/register', auth = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/login" element={<div>страница-входа</div>} />
      <Route path="/tasks" element={<div>страница-задач</div>} />
    </Routes>,
    { route, status: 'anonymous', ...auth },
  );
}

async function fillAndSubmit(user, email = '  new@test.local  ', password = 'пароль-123') {
  await user.type(screen.getByTestId('register-email'), email);
  await user.type(screen.getByTestId('register-password'), password);
  await user.click(screen.getByTestId('register-submit'));
}

test('register-form — форма регистрации отображается', () => {
  renderRegister();
  expect(screen.getByTestId('register-form')).toBeInTheDocument();
});

test('register-email — принимает ввод', async () => {
  const user = userEvent.setup();
  renderRegister();
  await user.type(screen.getByTestId('register-email'), 'new@test.local');
  expect(screen.getByTestId('register-email')).toHaveValue('new@test.local');
});

test('register-password — принимает ввод', async () => {
  const user = userEvent.setup();
  renderRegister();
  await user.type(screen.getByTestId('register-password'), 'пароль-123');
  expect(screen.getByTestId('register-password')).toHaveValue('пароль-123');
});

test('register-submit — сначала register, затем login с теми же данными, email обрезан', async () => {
  const user = userEvent.setup();
  renderRegister();
  mockAuthValue.register.mockResolvedValueOnce({ id: 2 });
  mockAuthValue.login.mockResolvedValueOnce({ id: 2 });
  await fillAndSubmit(user);
  expect(mockAuthValue.register).toHaveBeenCalledTimes(1);
  expect(mockAuthValue.register).toHaveBeenCalledWith('new@test.local', 'пароль-123');
  expect(mockAuthValue.login).toHaveBeenCalledTimes(1);
  expect(mockAuthValue.login).toHaveBeenCalledWith('new@test.local', 'пароль-123');
});

test('register-submit — во время запроса текст «Создание…» и кнопка недоступна', async () => {
  const user = userEvent.setup();
  renderRegister();
  mockAuthValue.register.mockReturnValueOnce(new Promise(() => {}));
  await fillAndSubmit(user);
  const button = screen.getByTestId('register-submit');
  expect(button).toHaveTextContent('Создание…');
  expect(button).toBeDisabled();
});

test('register-submit — ошибка регистрации показывает сообщение, login не вызывается', async () => {
  const user = userEvent.setup();
  renderRegister();
  mockAuthValue.register.mockRejectedValueOnce({
    response: { status: 409, data: { error: { code: 'CONFLICT', message: 'Пользователь уже существует', details: [] } } },
  });
  await fillAndSubmit(user);
  expect(await screen.findByRole('alert')).toHaveTextContent('Пользователь уже существует');
  expect(mockAuthValue.login).not.toHaveBeenCalled();
  expect(screen.getByTestId('register-submit')).toHaveTextContent('Создать аккаунт');
});

test('register-submit — после успеха переход на «/tasks»', async () => {
  const user = userEvent.setup();
  renderRegister();
  mockAuthValue.register.mockResolvedValueOnce({ id: 2 });
  mockAuthValue.login.mockResolvedValueOnce({ id: 2 });
  await fillAndSubmit(user);
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('register-login-link — ведёт на страницу входа', async () => {
  const user = userEvent.setup();
  renderRegister();
  await user.click(screen.getByTestId('register-login-link'));
  expect(await screen.findByText('страница-входа')).toBeInTheDocument();
});

test('авторизованного переводит на «/tasks», форма не показывается', () => {
  renderRegister('/register', { status: 'authenticated' }); // рендер по умолчанию — anonymous
  expect(screen.getByText('страница-задач')).toBeInTheDocument();
  expect(screen.queryByTestId('register-form')).not.toBeInTheDocument();
});

test('заголовок «Регистрация» и подсказка о пароле', () => {
  renderRegister();
  expect(screen.getByRole('heading', { level: 1, name: 'Регистрация' })).toBeInTheDocument();
  expect(screen.getByText('8–72 символа: буква, цифра и спецсимвол')).toBeInTheDocument();
});
