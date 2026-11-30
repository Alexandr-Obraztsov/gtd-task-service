// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import ProjectDetailsPage from './ProjectDetailsPage';

const mocks = vi.hoisted(() => ({
  listProjects: vi.fn(),
  createProject: vi.fn(),
  getProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  listTasks: vi.fn(),
  getTask: vi.fn(),
  createTask: vi.fn(),
  replaceTask: vi.fn(),
  patchTask: vi.fn(),
  deleteTask: vi.fn(),
}));

vi.mock('../api/projects', () => ({
  listProjects: mocks.listProjects,
  createProject: mocks.createProject,
  getProject: mocks.getProject,
  updateProject: mocks.updateProject,
  deleteProject: mocks.deleteProject,
}));

vi.mock('../api/tasks', () => ({
  listTasks: mocks.listTasks,
  getTask: mocks.getTask,
  createTask: mocks.createTask,
  replaceTask: mocks.replaceTask,
  patchTask: mocks.patchTask,
  deleteTask: mocks.deleteTask,
}));

const STATS = { total: 3, done: 1, active: 2, nextActionId: 7, nextActionTitle: 'Заказать машину' };

const PROJECT = {
  id: 5,
  name: 'Переезд',
  description: 'Кухня, коридор',
  status: 'active',
  completedAt: null,
  createdAt: '2026-01-01T10:00:00.000Z',
  stats: STATS,
};

function task(id, { title = `Задача ${id}`, status = 'next', previousStatus = null, dueDate = null } = {}) {
  return { id, title, status, previousStatus, dueDate, projectId: 5 };
}

function renderPage({ project = PROJECT, tasks = [task(11), task(12, { status: 'done', previousStatus: 'next' })], total = null, autoMock = true } = {}) {
  // autoMock=false: тест сам настраивает моки до рендера (pending-обещания, ошибки).
  if (autoMock) {
    mocks.getProject.mockResolvedValue(project);
    mocks.listTasks.mockResolvedValue({ items: tasks, total: total ?? tasks.length });
  }
  return renderWithProviders(
    <Routes>
      <Route path="/projects/:id" element={<ProjectDetailsPage />} />
    </Routes>,
    { route: '/projects/5' },
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

// Отказ в формате ответа сервера: normalizeError пробрасывает error.message.
function serverError(message) {
  return { response: { status: 500, data: { error: { code: 'HTTP_ERROR', message } } } };
}

test('project-details-loading — индикатор на время загрузки, затем данные', async () => {
  let resolveGet;
  mocks.getProject.mockReturnValue(new Promise((resolve) => { resolveGet = resolve; }));
  mocks.listTasks.mockResolvedValue({ items: [], total: 0 });
  renderPage({ autoMock: false });
  expect(screen.getByTestId('project-details-loading')).toBeInTheDocument();
  resolveGet(PROJECT);
  expect(await screen.findByRole('heading', { level: 1, name: 'Переезд' })).toBeInTheDocument();
  expect(screen.queryByTestId('project-details-loading')).not.toBeInTheDocument();
});

test('project-details-tasks-loading — отдельный индикатор для списка задач', async () => {
  mocks.getProject.mockResolvedValue(PROJECT);
  mocks.listTasks.mockReturnValue(new Promise(() => {})); // задачи грузятся
  renderPage({ autoMock: false });
  expect(await screen.findByRole('heading', { level: 1, name: 'Переезд' })).toBeInTheDocument();
  expect(screen.getByTestId('project-details-tasks-loading')).toBeInTheDocument();
});

test('перегрузка задач после действия: старый список остаётся на экране со стилем is-refreshing, без индикатора', async () => {
  const user = userEvent.setup();
  mocks.getProject.mockResolvedValue(PROJECT);
  mocks.listTasks.mockResolvedValueOnce({ items: [task(11)], total: 1 });
  mocks.listTasks.mockReturnValue(new Promise(() => {})); // перегрузка висит
  mocks.patchTask.mockResolvedValue(task(11, { status: 'done', previousStatus: 'next' }));
  renderPage({ autoMock: false });
  await screen.findByTestId('project-details-tasks-list');
  await user.click(screen.getByTestId('project-details-task-toggle'));
  await waitFor(() => expect(mocks.listTasks).toHaveBeenCalledTimes(2));
  // Список не заменён спиннером: старая строка видна, список помечен как обновляющийся.
  expect(screen.queryByTestId('project-details-tasks-loading')).not.toBeInTheDocument();
  expect(screen.getByTestId('project-details-task-title')).toHaveTextContent('Задача 11');
  expect(screen.getByTestId('project-details-tasks-list')).toHaveClass('is-refreshing');
});

test('перегрузка проекта после действия: детали остаются на экране, без индикатора', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByTestId('project-details-status');
  let resolveUpdate;
  mocks.updateProject.mockReturnValue(new Promise((resolve) => { resolveUpdate = resolve; }));
  await user.click(screen.getByTestId('project-details-toggle-status'));
  // Пока ответ не пришёл, проект не заменяется индикатором загрузки.
  expect(screen.queryByTestId('project-details-loading')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Переезд' })).toBeInTheDocument();
  resolveUpdate({ ...PROJECT, status: 'done', completedAt: '2026-03-01T10:00:00.000Z' });
  expect(await screen.findByTestId('project-details-status')).toHaveTextContent('Завершён');
});

test('повторная ошибка перегрузки задач не скрывает загруженный список', async () => {
  const user = userEvent.setup();
  mocks.getProject.mockResolvedValue(PROJECT);
  mocks.listTasks.mockResolvedValueOnce({ items: [task(11)], total: 1 });
  mocks.listTasks.mockRejectedValue(serverError('Сервер недоступен'));
  mocks.patchTask.mockResolvedValue(task(11, { status: 'done', previousStatus: 'next' }));
  renderPage({ autoMock: false });
  await screen.findByTestId('project-details-tasks-list');
  await user.click(screen.getByTestId('project-details-task-toggle'));
  await waitFor(() => expect(mocks.listTasks).toHaveBeenCalledTimes(2));
  expect(screen.getByTestId('project-details-tasks-list')).toBeInTheDocument();
  expect(screen.getByTestId('error-message')).toHaveTextContent('Сервер недоступен');
});

test('данные проекта: статус, описание, даты', async () => {
  renderPage({
    project: { ...PROJECT, completedAt: '2026-02-01T12:00:00.000Z' },
  });
  await screen.findByRole('heading', { level: 1, name: 'Переезд' });
  expect(screen.getByTestId('project-details-status')).toHaveTextContent('Активен');
  expect(screen.getByTestId('project-details-description')).toHaveTextContent('Кухня, коридор');
  expect(screen.getByText('Завершён')).toBeInTheDocument();
  await waitFor(() => expect(mocks.getProject).toHaveBeenCalledWith('5', expect.anything()));
});

test('project-details-stats — total, done, active', async () => {
  renderPage();
  await screen.findByRole('heading', { level: 1, name: 'Переезд' });
  expect(screen.getByTestId('project-details-stats')).toBeInTheDocument();
  expect(screen.getByTestId('project-details-stats-total')).toHaveTextContent('3');
  expect(screen.getByTestId('project-details-stats-done')).toHaveTextContent('1');
  expect(screen.getByTestId('project-details-stats-active')).toHaveTextContent('2');
});

test('project-details-next-action — ссылка на следующее действие', async () => {
  renderPage();
  await screen.findByRole('heading', { level: 1, name: 'Переезд' });
  const next = screen.getByTestId('project-details-next-action');
  expect(next).toHaveTextContent('Заказать машину');
  expect(next).toHaveAttribute('href', '/tasks/7');
});

test('без следующего действия — project-details-no-next', async () => {
  renderPage({ project: { ...PROJECT, stats: { ...STATS, nextActionId: null, nextActionTitle: null } } });
  await screen.findByRole('heading', { level: 1, name: 'Переезд' });
  expect(screen.getByTestId('project-details-no-next')).toBeInTheDocument();
  expect(screen.queryByTestId('project-details-next-action')).not.toBeInTheDocument();
});

test('project-details-edit — ссылка на редактирование проекта', async () => {
  renderPage();
  await screen.findByRole('heading', { level: 1, name: 'Переезд' });
  expect(screen.getByTestId('project-details-edit')).toHaveAttribute('href', '/projects/5/edit');
});

test('project-details-toggle-status — «Завершить» обновляет проект ответом сервера', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByRole('heading', { level: 1, name: 'Переезд' });
  mocks.updateProject.mockResolvedValue({ ...PROJECT, status: 'done', completedAt: '2026-03-01T10:00:00.000Z' });
  await user.click(screen.getByTestId('project-details-toggle-status'));
  await waitFor(() => expect(mocks.updateProject).toHaveBeenCalledWith('5', { status: 'done' }));
  expect(await screen.findByTestId('project-details-status')).toHaveTextContent('Завершён');
});

test('project-details-toggle-status — «Возобновить» у завершённого проекта', async () => {
  const user = userEvent.setup();
  renderPage({ project: { ...PROJECT, status: 'done', completedAt: '2026-03-01T10:00:00.000Z' } });
  await screen.findByTestId('project-details-status');
  expect(screen.getByTestId('project-details-toggle-status')).toHaveTextContent('Возобновить');
  mocks.updateProject.mockResolvedValue({ ...PROJECT, status: 'active' });
  await user.click(screen.getByTestId('project-details-toggle-status'));
  await waitFor(() => expect(mocks.updateProject).toHaveBeenCalledWith('5', { status: 'active' }));
  expect(await screen.findByTestId('project-details-status')).toHaveTextContent('Активен');
});

test('project-details-add-task — ссылка «Добавить задачу» с projectId в параметрах', async () => {
  renderPage();
  await screen.findByRole('heading', { level: 1, name: 'Переезд' });
  expect(screen.getByTestId('project-details-add-task')).toHaveAttribute('href', '/tasks/new?projectId=5');
});

test('список задач проекта запрашивается фильтром projectId', async () => {
  renderPage();
  await screen.findByTestId('project-details-tasks-list');
  expect(mocks.listTasks).toHaveBeenCalledWith({ projectId: '5', limit: 20, offset: 0 }, expect.anything());
  expect(screen.getAllByTestId('project-details-task-title')[0]).toHaveTextContent('Задача 11');
  expect(screen.getAllByTestId('project-details-task-status')[0]).toHaveTextContent('Следующие');
});

test('у каждой задачи: «Редактировать», «Завершить»/«Возобновить», «Убрать из проекта»', async () => {
  renderPage();
  await screen.findByTestId('project-details-tasks-list');
  expect(screen.getAllByTestId('project-details-task-edit')[0]).toHaveAttribute('href', '/tasks/11/edit');
  expect(screen.getAllByTestId('project-details-task-toggle')[0]).toHaveTextContent('Завершить');
  expect(screen.getAllByTestId('project-details-task-toggle')[1]).toHaveTextContent('Возобновить');
  expect(screen.getAllByTestId('project-details-task-remove')).toHaveLength(2);
});

test('«Завершить» задачи — patchTask со статусом done и перезагрузка проекта и задач', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByTestId('project-details-tasks-list');
  mocks.patchTask.mockResolvedValue(task(11, { status: 'done', previousStatus: 'next' }));
  await user.click(screen.getAllByTestId('project-details-task-toggle')[0]);
  await waitFor(() => expect(mocks.patchTask).toHaveBeenCalledWith(11, { status: 'done' }));
  await waitFor(() => {
    expect(mocks.listTasks).toHaveBeenCalledTimes(2);
    expect(mocks.getProject).toHaveBeenCalledTimes(2);
  });
});

test('«Возобновить» задачи — patchTask с previousStatus задачи', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByTestId('project-details-tasks-list');
  mocks.patchTask.mockResolvedValue(task(12, { status: 'next' }));
  await user.click(screen.getAllByTestId('project-details-task-toggle')[1]);
  await waitFor(() => expect(mocks.patchTask).toHaveBeenCalledWith(12, { status: 'next' }));
});

test('«Возобновить» без previousStatus — возвращается во «Входящие»', async () => {
  const user = userEvent.setup();
  renderPage({ tasks: [task(13, { status: 'done', previousStatus: null })], total: 1 });
  await screen.findByTestId('project-details-tasks-list');
  mocks.patchTask.mockResolvedValue(task(13, { status: 'inbox' }));
  await user.click(screen.getByTestId('project-details-task-toggle'));
  await waitFor(() => expect(mocks.patchTask).toHaveBeenCalledWith(13, { status: 'inbox' }));
});

test('«Убрать из проекта» — patchTask с projectId: null', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByTestId('project-details-tasks-list');
  mocks.patchTask.mockResolvedValue(task(11, { status: 'next' }));
  await user.click(screen.getAllByTestId('project-details-task-remove')[0]);
  await waitFor(() => expect(mocks.patchTask).toHaveBeenCalledWith(11, { projectId: null }));
  await waitFor(() => expect(mocks.listTasks).toHaveBeenCalledTimes(2));
});

test('пустой список задач — project-details-tasks-empty', async () => {
  renderPage({ tasks: [], total: 0 });
  expect(await screen.findByTestId('project-details-tasks-empty')).toBeInTheDocument();
});

test('пагинация задач: «Вперёд» запрашивает следующую страницу по projectId', async () => {
  const user = userEvent.setup();
  const tasks = Array.from({ length: 20 }, (_, index) => task(index + 1));
  renderPage({ tasks, total: 45 });
  await screen.findByTestId('project-details-tasks-list');
  expect(screen.getByTestId('project-details-tasks-info')).toHaveTextContent('1–20 из 45');
  expect(screen.getByTestId('project-details-tasks-prev')).toBeDisabled();
  await user.click(screen.getByTestId('project-details-tasks-next'));
  await waitFor(() => {
    expect(mocks.listTasks).toHaveBeenLastCalledWith({ projectId: '5', limit: 20, offset: 20 }, expect.anything());
  });
  expect(await screen.findByTestId('project-details-tasks-info')).toHaveTextContent('21–40 из 45');
});

test('ошибка загрузки проекта — error-message с «Повторить»', async () => {
  const user = userEvent.setup();
  mocks.getProject.mockRejectedValueOnce(serverError('Сеть недоступна'));
  mocks.getProject.mockResolvedValue(PROJECT);
  mocks.listTasks.mockResolvedValue({ items: [], total: 0 });
  renderPage();
  expect(await screen.findByTestId('error-message')).toHaveTextContent('Сеть недоступна');
  await user.click(screen.getByTestId('feedback-retry'));
  expect(await screen.findByRole('heading', { level: 1, name: 'Переезд' })).toBeInTheDocument();
});

test('ошибка списка задач — error-message с «Повторить», проект остаётся видимым', async () => {
  const user = userEvent.setup();
  mocks.getProject.mockResolvedValue(PROJECT);
  mocks.listTasks.mockRejectedValue(serverError('Сервер недоступен'));
  renderPage({ autoMock: false });
  await screen.findByRole('heading', { level: 1, name: 'Переезд' });
  expect(await screen.findByTestId('error-message')).toHaveTextContent('Сервер недоступен');
  expect(screen.getByTestId('project-details-edit')).toBeInTheDocument();
  await user.click(screen.getByTestId('feedback-retry'));
  await waitFor(() => expect(mocks.listTasks).toHaveBeenCalledTimes(2));
});

test('ошибка действия над задачей — error-message', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByTestId('project-details-tasks-list');
  mocks.patchTask.mockRejectedValue(serverError('Сервер недоступен'));
  await user.click(screen.getAllByTestId('project-details-task-remove')[0]);
  expect(await screen.findByTestId('error-message')).toHaveTextContent('Сервер недоступен');
});

test('ошибка действия над проектом — error-message', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByRole('heading', { level: 1, name: 'Переезд' });
  mocks.updateProject.mockRejectedValue(serverError('Сервер недоступен'));
  await user.click(screen.getByTestId('project-details-toggle-status'));
  expect(await screen.findByTestId('error-message')).toHaveTextContent('Сервер недоступен');
});
