// Важно: подмена AuthContext регистрируется здесь, поэтому этот импорт — первый.
import { renderWithProviders, mockAuthValue } from '../test/render';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import Layout from './Layout';
import { INBOX_UPDATED_EVENT } from '../hooks/useInbox';

const mocks = vi.hoisted(() => ({
  listTasks: vi.fn(),
  useNotifications: vi.fn(),
}));

vi.mock('../api/tasks', () => ({ listTasks: mocks.listTasks }));
vi.mock('../hooks/useNotifications', () => ({ useNotifications: mocks.useNotifications }));

function TasksProbe() {
  const { search } = useLocation();
  return <div>{`страница-задач ${search}`}</div>;
}

function renderLayout(route = '/', auth = {}, { unreadCount = 0, inboxTotal = 0 } = {}) {
  mocks.listTasks.mockReset().mockResolvedValue({ items: [], total: inboxTotal });
  mocks.useNotifications.mockReset().mockReturnValue({ unreadCount });
  return renderWithProviders(
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<div>страница-главная</div>} />
        <Route path="/inbox" element={<div>страница-входящих</div>} />
        <Route path="/tasks" element={<TasksProbe />} />
        <Route path="/contexts" element={<div>страница-контекстов</div>} />
        <Route path="/projects/*" element={<div>страница-проектов</div>} />
        <Route path="/review" element={<div>страница-обзора</div>} />
        <Route path="/notifications" element={<div>страница-уведомлений</div>} />
        <Route path="/users" element={<div>страница-пользователей</div>} />
        <Route path="/login" element={<div>страница-входа</div>} />
        <Route path="/register" element={<div>страница-регистрации</div>} />
      </Route>
    </Routes>,
    { route, ...auth },
  );
}

const AUTHENTICATED_LINKS = [
  ['layout-nav-inbox', '/inbox'],
  ['layout-nav-next', '/tasks?status=next'],
  ['layout-nav-scheduled', '/tasks?status=scheduled'],
  ['layout-nav-waiting', '/tasks?status=waiting'],
  ['layout-nav-someday', '/tasks?status=someday'],
  ['layout-nav-done', '/tasks?status=done'],
  ['layout-nav-tasks', '/tasks'],
  ['layout-nav-contexts', '/contexts'],
  ['layout-nav-projects', '/projects'],
  ['layout-nav-review', '/review'],
];

test('layout-brand — ссылка на главную с текстом GTD Tasks', () => {
  renderLayout();
  const brand = screen.getByTestId('layout-brand');
  expect(brand).toHaveAttribute('href', '/');
  expect(brand).toHaveTextContent('GTD Tasks');
});

test('layout-nav-home («Сегодня») — ведёт на «/» и подсвечивается на «/»', async () => {
  const user = userEvent.setup();
  renderLayout();
  const navHome = screen.getByTestId('layout-nav-home');
  expect(navHome).toHaveAttribute('href', '/');
  expect(navHome).toHaveTextContent('Сегодня');
  expect(navHome).toHaveClass('active');
  await user.click(navHome);
  expect(await screen.findByText('страница-главная')).toBeInTheDocument();
});

test('layout-nav-home («Сегодня») не подсвечивается на внутренних страницах', () => {
  renderLayout('/tasks');
  expect(screen.getByTestId('layout-nav-home')).not.toHaveClass('active');
});

test('все пункты навигации авторизованного пользователя имеют href из C4', () => {
  renderLayout();
  for (const [testid, href] of AUTHENTICATED_LINKS) {
    expect(screen.getByTestId(testid)).toHaveAttribute('href', href);
  }
  expect(screen.getByTestId('notification-center-link')).toHaveAttribute('href', '/notifications');
});

test.each([
  ['/tasks?status=next', 'layout-nav-next', 'layout-nav-tasks'],
  ['/tasks?status=scheduled', 'layout-nav-scheduled', 'layout-nav-tasks'],
  ['/tasks?status=waiting', 'layout-nav-waiting', 'layout-nav-tasks'],
  ['/tasks?status=someday', 'layout-nav-someday', 'layout-nav-tasks'],
  ['/tasks?status=done', 'layout-nav-done', 'layout-nav-tasks'],
])('фильтр %s подсвечивает свой пункт и не подсвечивает «Все задачи»', (route, activeTestid, inactiveTestid) => {
  renderLayout(route);
  expect(screen.getByTestId(activeTestid)).toHaveClass('active');
  expect(screen.getByTestId(inactiveTestid)).not.toHaveClass('active');
});

test('на «/tasks» подсвечивается «Все задачи», а фильтры — нет', () => {
  renderLayout('/tasks');
  expect(screen.getByTestId('layout-nav-tasks')).toHaveClass('active');
  expect(screen.getByTestId('layout-nav-next')).not.toHaveClass('active');
});

test.each([
  ['/inbox', 'layout-nav-inbox'],
  ['/contexts', 'layout-nav-contexts'],
  ['/projects', 'layout-nav-projects'],
  ['/review', 'layout-nav-review'],
  ['/notifications', 'notification-center-link'],
])('на %s подсвечивается %s', (route, testid) => {
  renderLayout(route);
  expect(screen.getByTestId(testid)).toHaveClass('active');
});

test('подраздел страницы проекта подсвечивает «Проекты»', () => {
  renderLayout('/projects/5');
  expect(screen.getByTestId('layout-nav-projects')).toHaveClass('active');
});

test.each([
  ['layout-nav-inbox', 'страница-входящих'],
  ['layout-nav-contexts', 'страница-контекстов'],
  ['layout-nav-projects', 'страница-проектов'],
  ['layout-nav-review', 'страница-обзора'],
])('клик по %s открывает нужную страницу', async (testid, text) => {
  const user = userEvent.setup();
  renderLayout('/');
  await user.click(screen.getByTestId(testid));
  expect(await screen.findByText(text)).toBeInTheDocument();
});

test('клик по «Следующие» открывает /tasks со статусом next', async () => {
  const user = userEvent.setup();
  renderLayout('/');
  await user.click(screen.getByTestId('layout-nav-next'));
  expect(await screen.findByText('страница-задач ?status=next')).toBeInTheDocument();
});

test('клик по колокольчику открывает страницу уведомлений', async () => {
  const user = userEvent.setup();
  renderLayout('/');
  await user.click(screen.getByTestId('notification-center-link'));
  expect(await screen.findByText('страница-уведомлений')).toBeInTheDocument();
});

test('счётчик входящих — total из GET /tasks?status=inbox&limit=1', async () => {
  renderLayout('/', {}, { inboxTotal: 4 });
  expect(await screen.findByTestId('layout-inbox-count')).toHaveTextContent('4');
  expect(mocks.listTasks).toHaveBeenCalledWith({ status: 'inbox', limit: 1 }, expect.any(AbortSignal));
});

test('при пустых входящих счётчик не показывается, но запрос выполнен с limit=1', async () => {
  renderLayout('/');
  expect(mocks.listTasks).toHaveBeenCalledWith({ status: 'inbox', limit: 1 }, expect.any(AbortSignal));
  expect(await screen.findByTestId('layout-nav-inbox')).toBeInTheDocument();
  expect(screen.queryByTestId('layout-inbox-count')).not.toBeInTheDocument();
});

test('анониму счётчик входящих не запрашивается', () => {
  renderLayout('/', { status: 'anonymous' });
  expect(mocks.listTasks).not.toHaveBeenCalled();
});

test('счётчик входящих перечитывается при смене страницы', async () => {
  const user = userEvent.setup();
  renderLayout('/');
  await screen.findByTestId('layout-nav-inbox'); // первый запрос — за сеанс
  await user.click(screen.getByTestId('layout-nav-inbox'));
  expect(await screen.findByText('страница-входящих')).toBeInTheDocument();
  await waitFor(() => expect(mocks.listTasks).toHaveBeenCalledTimes(2));
  expect(mocks.listTasks).toHaveBeenNthCalledWith(2, { status: 'inbox', limit: 1 }, expect.any(AbortSignal));
});

test('счётчик входящих перечитывается по событию разбора входящих', async () => {
  renderLayout('/', {}, { inboxTotal: 3 });
  expect(await screen.findByTestId('layout-inbox-count')).toHaveTextContent('3');

  mocks.listTasks.mockResolvedValue({ items: [], total: 0 }); // после разбора входящих пусто
  act(() => {
    window.dispatchEvent(new CustomEvent(INBOX_UPDATED_EVENT));
  });
  await waitFor(() => expect(screen.queryByTestId('layout-inbox-count')).not.toBeInTheDocument());
  expect(mocks.listTasks).toHaveBeenCalledTimes(2);
});

test('счётчик входящих сразу обновляется по оптимистичному событию разбора', async () => {
  renderLayout('/', {}, { inboxTotal: 1 });
  expect(await screen.findByTestId('layout-inbox-count')).toHaveTextContent('1');

  act(() => {
    window.dispatchEvent(new CustomEvent(INBOX_UPDATED_EVENT, { detail: { total: 0, optimistic: true } }));
  });
  expect(screen.queryByTestId('layout-inbox-count')).not.toBeInTheDocument();
  expect(mocks.listTasks).toHaveBeenCalledTimes(1);
});

test('колокольчик показывает счётчик непрочитанных из useNotifications', () => {
  renderLayout('/', {}, { unreadCount: 5 });
  expect(screen.getByTestId('notification-center-count')).toHaveTextContent('5');
});

test('при нуле непрочитанных счётчик колокольчика скрыт', () => {
  renderLayout();
  expect(screen.queryByTestId('notification-center-count')).not.toBeInTheDocument();
});

test('layout-nav-users — виден модератору и ведёт на /users', async () => {
  const user = userEvent.setup();
  renderLayout('/', { user: { id: 2, email: 'mod@gtd.local', role: 'moderator' } });
  const navUsers = screen.getByTestId('layout-nav-users');
  expect(navUsers).toHaveAttribute('href', '/users');
  await user.click(navUsers);
  expect(await screen.findByText('страница-пользователей')).toBeInTheDocument();
});

test('layout-nav-users — виден администратору', () => {
  renderLayout('/', { user: { id: 3, email: 'admin@gtd.local', role: 'admin' } });
  expect(screen.getByTestId('layout-nav-users')).toBeInTheDocument();
});

test('layout-nav-users — не виден роли user', () => {
  renderLayout();
  expect(screen.queryByTestId('layout-nav-users')).not.toBeInTheDocument();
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

test('шапка показывает email и роль пользователя', () => {
  renderLayout('/', { user: { id: 1, email: 'admin@gtd.local', role: 'admin' } });
  expect(screen.getByTestId('layout-user-chip')).toHaveTextContent('admin@gtd.local · admin');
});

test('анониму не показываются пункты для авторизованных, но видны вход и регистрация', () => {
  renderLayout('/', { status: 'anonymous' });
  for (const [testid] of AUTHENTICATED_LINKS) {
    expect(screen.queryByTestId(testid)).not.toBeInTheDocument();
  }
  expect(screen.queryByTestId('notification-center-link')).not.toBeInTheDocument();
  expect(screen.getByTestId('layout-nav-login')).toHaveAttribute('href', '/login');
  expect(screen.getByTestId('layout-nav-register')).toHaveAttribute('href', '/register');
});

test('layout-nav-login — ведёт на страницу входа, layout-nav-register — на регистрацию', async () => {
  const user = userEvent.setup();
  renderLayout('/', { status: 'anonymous' });
  await user.click(screen.getByTestId('layout-nav-login'));
  expect(await screen.findByText('страница-входа')).toBeInTheDocument();
  await user.click(screen.getByTestId('layout-nav-register'));
  expect(await screen.findByText('страница-регистрации')).toBeInTheDocument();
});

// Мобильное меню: кнопка открывает выдвижную панель (aria-expanded и класс оболочки), фон закрывает.
test('layout-menu — открывает выдвижную панель и закрывает её по фону', async () => {
  const user = userEvent.setup();
  renderLayout();
  const menu = screen.getByTestId('layout-menu');
  expect(menu).toHaveAttribute('aria-expanded', 'false');
  expect(document.querySelector('.app')).not.toHaveClass('sidebar-open');

  await user.click(menu);
  expect(screen.getByTestId('layout-menu')).toHaveAttribute('aria-expanded', 'true');
  expect(document.querySelector('.app')).toHaveClass('sidebar-open');

  await user.click(document.querySelector('.sidebar-backdrop'));
  expect(screen.getByTestId('layout-menu')).toHaveAttribute('aria-expanded', 'false');
  expect(document.querySelector('.app')).not.toHaveClass('sidebar-open');
});

test('layout-menu — закрывает панель при переходе по ссылке', async () => {
  const user = userEvent.setup();
  renderLayout();
  await user.click(screen.getByTestId('layout-menu'));
  expect(document.querySelector('.app')).toHaveClass('sidebar-open');

  await user.click(screen.getByTestId('layout-nav-contexts'));
  expect(document.querySelector('.app')).not.toHaveClass('sidebar-open');
});

test('layout-menu — анониму не виден', () => {
  renderLayout('/', { status: 'anonymous' });
  expect(screen.queryByTestId('layout-menu')).not.toBeInTheDocument();
});
