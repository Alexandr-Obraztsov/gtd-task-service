// Важно: подмена AuthContext регистрируется здесь, поэтому этот импорт — первый.
import { renderWithProviders, mockAuthValue } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import Layout from './Layout';

function renderLayout(route = '/', auth = {}) {
  return renderWithProviders(
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<div>страница-главная</div>} />
        <Route path="/tasks" element={<div>страница-задач</div>} />
        <Route path="/login" element={<div>страница-входа</div>} />
        <Route path="/register" element={<div>страница-регистрации</div>} />
      </Route>
    </Routes>,
    { route, ...auth },
  );
}

test('layout-brand — ссылка на главную с текстом GTD Tasks', () => {
  renderLayout();
  const brand = screen.getByTestId('layout-brand');
  expect(brand).toHaveAttribute('href', '/');
  expect(brand).toHaveTextContent('GTD Tasks');
});

test('layout-nav-home — ведёт на «/» и подсвечивается на «/»', async () => {
  const user = userEvent.setup();
  renderLayout();
  const navHome = screen.getByTestId('layout-nav-home');
  expect(navHome).toHaveAttribute('href', '/');
  expect(navHome).toHaveClass('active');
  await user.click(navHome);
  expect(await screen.findByText('страница-главная')).toBeInTheDocument();
});

test('layout-nav-tasks — виден авторизованным, ведёт на «/tasks» и подсвечивается там', async () => {
  const user = userEvent.setup();
  renderLayout('/tasks');
  const navTasks = screen.getByTestId('layout-nav-tasks');
  expect(navTasks).toHaveAttribute('href', '/tasks');
  expect(navTasks).toHaveClass('active');
  await user.click(navTasks);
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('layout-nav-tasks — не виден анониму', () => {
  renderLayout('/', { status: 'anonymous' });
  expect(screen.queryByTestId('layout-nav-tasks')).not.toBeInTheDocument();
});

test('layout-logout — вызывает logout и переводит на страницу входа', async () => {
  const user = userEvent.setup();
  renderLayout();
  mockAuthValue.logout.mockResolvedValueOnce();
  await user.click(screen.getByTestId('layout-logout'));
  expect(mockAuthValue.logout).toHaveBeenCalledTimes(1);
  expect(await screen.findByText('страница-входа')).toBeInTheDocument();
});

test('layout-logout — не виден анониму', () => {
  renderLayout('/', { status: 'anonymous' });
  expect(screen.queryByTestId('layout-logout')).not.toBeInTheDocument();
});

test('layout-nav-login — виден только анониму и ведёт на «/login»', async () => {
  const user = userEvent.setup();
  renderLayout('/', { status: 'anonymous' });
  const navLogin = screen.getByTestId('layout-nav-login');
  expect(navLogin).toHaveAttribute('href', '/login');
  await user.click(navLogin);
  expect(await screen.findByText('страница-входа')).toBeInTheDocument();
});

test('layout-nav-login — не виден авторизованному', () => {
  renderLayout();
  expect(screen.queryByTestId('layout-nav-login')).not.toBeInTheDocument();
});

test('layout-nav-register — виден только анониму и ведёт на «/register»', async () => {
  const user = userEvent.setup();
  renderLayout('/', { status: 'anonymous' });
  const navRegister = screen.getByTestId('layout-nav-register');
  expect(navRegister).toHaveAttribute('href', '/register');
  await user.click(navRegister);
  expect(await screen.findByText('страница-регистрации')).toBeInTheDocument();
});

test('layout-nav-register — не виден авторизованному', () => {
  renderLayout();
  expect(screen.queryByTestId('layout-nav-register')).not.toBeInTheDocument();
});

test('шапка показывает email и роль пользователя', () => {
  renderLayout('/', { user: { id: 1, email: 'admin@gtd.local', role: 'admin' } });
  expect(screen.getByText('admin@gtd.local · admin')).toBeInTheDocument();
});
