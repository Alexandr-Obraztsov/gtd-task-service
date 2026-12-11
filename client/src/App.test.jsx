// Важно: подмена AuthContext регистрируется здесь, поэтому этот импорт — первый.
import { renderWithProviders } from './test/render';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, vi } from 'vitest';
import App from './App';

const mocks = vi.hoisted(() => ({
  listTasks: vi.fn(),
  getTask: vi.fn(),
  createTask: vi.fn(),
  replaceTask: vi.fn(),
  patchTask: vi.fn(),
  deleteTask: vi.fn(),
  listContexts: vi.fn(),
  listProjects: vi.fn(),
  getProject: vi.fn(),
  getUnreadCount: vi.fn(),
}));

// Моки по путям от src/ (файл лежит в src, а не в подкаталоге страниц).
vi.mock('./api/tasks', () => ({
  listTasks: mocks.listTasks,
  getTask: mocks.getTask,
  createTask: mocks.createTask,
  replaceTask: mocks.replaceTask,
  patchTask: mocks.patchTask,
  deleteTask: mocks.deleteTask,
}));
vi.mock('./api/contexts', () => ({ listContexts: mocks.listContexts }));
vi.mock('./api/projects', () => ({
  listProjects: mocks.listProjects,
  createProject: vi.fn(),
  getProject: mocks.getProject,
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
}));
vi.mock('./api/notifications', () => ({ getUnreadCount: mocks.getUnreadCount }));

const TASK = { id: 7, title: 'Разобрать почту', notes: '', status: 'inbox', dueDate: null, remindAt: null, contextId: null, createdAt: '2026-01-01T10:00:00.000Z', updatedAt: '2026-01-01T10:00:00.000Z' };

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.listTasks.mockResolvedValue({ items: [], total: 0 });
  mocks.getTask.mockResolvedValue(TASK);
  mocks.listContexts.mockResolvedValue([{ id: 1, name: '@дом', isPublic: false }]);
  mocks.listProjects.mockResolvedValue({ items: [], total: 0 });
  mocks.getProject.mockResolvedValue({ id: 5, name: 'Проект', ownerId: 1, description: '', status: 'active', completedAt: null, stats: { total: 0, done: 0, active: 0, nextActionId: null, nextActionTitle: null } });
  mocks.getUnreadCount.mockResolvedValue({ unreadCount: 0 });
});

// каждый маршрут рендерит свою страницу (требование 5): [маршрут, testid страницы]
const ROUTE_TO_TESTID = [
  ['/', 'home-tasks-link'],
  ['/today', 'home-tasks-link'],
  ['/inbox', 'inbox-root'],
  ['/tasks', 'tasks-quick-add-form'],
  ['/tasks/new', 'task-form'],
  ['/tasks/7', 'task-details-back'],
  ['/tasks/7/edit', 'task-form'],
  ['/contexts', 'contexts-root'],
  ['/projects', 'projects-root'],
  ['/projects/new', 'project-form-root'],
  ['/projects/5', 'project-details-root'],
  ['/projects/5/edit', 'project-form-root'],
  ['/notifications', 'notifications-root'],
  ['/review', 'weekly-review-root'],
];

test.each(ROUTE_TO_TESTID)('маршрут %s рендерит свою страницу (%s)', async (route, testid) => {
  renderWithProviders(<App />, { route });
  // Ленивый чанк страницы в тестовом воркере грузится дольше секунды — ждём дольше.
  // Страницы с данными (например, форма проекта в режиме правки) держат testid
  // и в состоянии «Загрузка…», и после прихода данных — при этом React заменяет
  // поддерево. Поэтому перепроверяем DOM на каждом тике: ссылка на узел из
  // промежуточного состояния могла бы оторваться от документа.
  await waitFor(() => expect(screen.getByTestId(testid)).toBeInTheDocument(), { timeout: 5000 });
});

test('маршрут /tasks/7 показывает загруженную задачу, а не состояние ошибки', async () => {
  renderWithProviders(<App />, { route: '/tasks/7' });
  expect(mocks.getTask).toHaveBeenCalledWith('7', expect.any(AbortSignal));
  expect(await screen.findByRole('heading', { level: 1, name: 'Разобрать почту' }, { timeout: 5000 })).toBeInTheDocument();
  expect(screen.queryByTestId('error-message')).not.toBeInTheDocument();
});

test.each([
  ['/login', 'login-form'],
  ['/register', 'register-form'],
])('анонимный маршрут %s рендерит свою форму', async (route, testid) => {
  renderWithProviders(<App />, { route, status: 'anonymous' });
  expect(await screen.findByTestId(testid, {}, { timeout: 5000 })).toBeInTheDocument();
});

test('неизвестный маршрут рендерит NotFoundPage', async () => {
  renderWithProviders(<App />, { route: '/несуществующий-путь', status: 'anonymous' });
  expect(await screen.findByTestId('not-found-home', {}, { timeout: 5000 })).toBeInTheDocument();
});

test('аноним при входе на защищённый маршрут перенаправляется на /login', async () => {
  renderWithProviders(<App />, { route: '/inbox', status: 'anonymous' });
  expect(await screen.findByTestId('login-form', {}, { timeout: 5000 })).toBeInTheDocument();
  expect(screen.queryByTestId('inbox-root')).not.toBeInTheDocument();
});

test('модератор видит каркас страницы пользователей на /users', async () => {
  renderWithProviders(<App />, { route: '/users', user: { id: 2, email: 'mod@gtd.local', role: 'moderator' } });
  expect(await screen.findByTestId('users-root', {}, { timeout: 5000 })).toBeInTheDocument();
});

test('администратор видит каркас страницы пользователей на /users', async () => {
  renderWithProviders(<App />, { route: '/users', user: { id: 3, email: 'admin@gtd.local', role: 'admin' } });
  expect(await screen.findByTestId('users-root', {}, { timeout: 5000 })).toBeInTheDocument();
});

test('роль user на /users видит «Недостаточно прав» со ссылкой на /tasks, а не каркас пользователей', async () => {
  renderWithProviders(<App />, { route: '/users' });
  const forbidden = await screen.findByTestId('forbidden-root', {}, { timeout: 5000 });
  expect(forbidden).toHaveTextContent('Недостаточно прав');
  expect(screen.queryByTestId('users-root')).not.toBeInTheDocument();
  const link = screen.getByTestId('forbidden-tasks-link');
  expect(link).toHaveAttribute('href', '/tasks');
  const user = userEvent.setup();
  await user.click(link);
  expect(await screen.findByTestId('tasks-quick-add-form', {}, { timeout: 5000 })).toBeInTheDocument();
});
