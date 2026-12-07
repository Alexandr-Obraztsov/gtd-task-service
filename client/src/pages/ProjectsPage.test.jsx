// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import ProjectsPage from './ProjectsPage';

const mocks = vi.hoisted(() => ({
  listProjects: vi.fn(),
  createProject: vi.fn(),
  getProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
}));

vi.mock('../api/projects', () => ({
  listProjects: mocks.listProjects,
  createProject: mocks.createProject,
  getProject: mocks.getProject,
  updateProject: mocks.updateProject,
  deleteProject: mocks.deleteProject,
}));

const STATS = { total: 3, done: 1, active: 2, nextActionId: 7, nextActionTitle: 'Заказать машину' };

function project(id, { name = `Проект ${id}`, status = 'active', stats = STATS } = {}) {
  return { id, name, description: 'Описание', status, stats };
}

function renderPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/projects" element={<ProjectsPage />} />
      <Route path="/projects/new" element={<div>страница-нового-проекта</div>} />
    </Routes>,
    { route: '/projects' },
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

// Отказ в формате ответа сервера: normalizeError пробрасывает error.message.
function serverError(message) {
  return { response: { status: 500, data: { error: { code: 'HTTP_ERROR', message } } } };
}

test('projects-loading — на время загрузки показывается индикатор, затем список', async () => {
  let resolveList;
  mocks.listProjects.mockReturnValue(new Promise((resolve) => { resolveList = resolve; }));
  renderPage();
  expect(screen.getByTestId('projects-loading')).toBeInTheDocument();
  resolveList({ items: [project(1)], total: 1 });
  expect(await screen.findByTestId('projects-list')).toBeInTheDocument();
  expect(screen.queryByTestId('projects-loading')).not.toBeInTheDocument();
});

test('проекты не загружены пусто: projects-empty и ссылка «Создать первый проект»', async () => {
  mocks.listProjects.mockResolvedValue({ items: [], total: 0 });
  renderPage();
  expect(await screen.findByTestId('projects-empty')).toBeInTheDocument();
  expect(screen.getByTestId('projects-empty-new-link')).toHaveAttribute('href', '/projects/new');
});

test('projects-new-link — ссылка «Новый проект» ведёт на /projects/new', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockResolvedValue({ items: [], total: 0 });
  renderPage();
  await screen.findByTestId('projects-empty');
  await user.click(screen.getByTestId('projects-new-link'));
  expect(await screen.findByText('страница-нового-проекта')).toBeInTheDocument();
});

test('projects-list — карточки с именем, статусом, прогрессом и следующим действием', async () => {
  mocks.listProjects.mockResolvedValue({ items: [project(1), project(2, { status: 'someday' })], total: 2 });
  renderPage();
  expect(await screen.findByTestId('projects-list')).toBeInTheDocument();
  expect(screen.getAllByTestId('project-card-name')[0]).toHaveTextContent('Проект 1');
  expect(screen.getAllByTestId('project-card-status')[0]).toHaveTextContent('Активен');
  expect(screen.getAllByTestId('project-card-progress')[0]).toHaveTextContent('Выполнено: 1 из 3');
  expect(screen.getAllByTestId('project-card-next-action')[0]).toHaveAttribute('href', '/tasks/7');
  expect(screen.getAllByTestId('project-card-root')).toHaveLength(2);
  expect(screen.getByTestId('projects-total')).toHaveTextContent('Всего: 2');
});

test('projects-status-filter — смена фильтра запрашивает проекты выбранного статуса и сбрасывает страницу', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockResolvedValue({ items: [project(1)], total: 1 });
  renderPage();
  await screen.findByTestId('projects-list');
  await user.selectOptions(screen.getByTestId('projects-status-filter'), 'done');
  await waitFor(() => {
    expect(mocks.listProjects).toHaveBeenLastCalledWith({ status: 'done', limit: 20, offset: 0 }, expect.anything());
  });
});

test('projects-status-filter — «Все статусы» снова без фильтра', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockResolvedValue({ items: [project(1)], total: 1 });
  renderPage();
  await screen.findByTestId('projects-list');
  await user.selectOptions(screen.getByTestId('projects-status-filter'), 'done');
  await waitFor(() => expect(mocks.listProjects).toHaveBeenCalledTimes(2));
  await user.selectOptions(screen.getByTestId('projects-status-filter'), '');
  await waitFor(() => {
    expect(mocks.listProjects).toHaveBeenLastCalledWith({ status: '', limit: 20, offset: 0 }, expect.anything());
  });
});

test('пагинация: при 45 проектах есть страницы, «Вперёд» запрашивает offset 20', async () => {
  const user = userEvent.setup();
  const items = Array.from({ length: 20 }, (_, index) => project(index + 1));
  mocks.listProjects.mockResolvedValue({ items, total: 45 });
  renderPage();
  await screen.findByTestId('projects-list');
  expect(screen.getByTestId('projects-page-info')).toHaveTextContent('1–20 из 45');
  expect(screen.getByTestId('projects-page-prev')).toBeDisabled();
  await user.click(screen.getByTestId('projects-page-next'));
  await waitFor(() => {
    expect(mocks.listProjects).toHaveBeenLastCalledWith({ status: '', limit: 20, offset: 20 }, expect.anything());
  });
  expect(await screen.findByTestId('projects-page-info')).toHaveTextContent('21–40 из 45');
});

test('пагинация: «Назад» возвращает на предыдущую страницу и отключается в начале', async () => {
  const user = userEvent.setup();
  const items = Array.from({ length: 20 }, (_, index) => project(index + 1));
  mocks.listProjects.mockResolvedValue({ items, total: 45 });
  renderPage();
  await screen.findByTestId('projects-list');
  await user.click(screen.getByTestId('projects-page-next'));
  expect(await screen.findByTestId('projects-page-info')).toHaveTextContent('21–40 из 45');
  expect(screen.getByTestId('projects-page-prev')).toBeEnabled();
  await user.click(screen.getByTestId('projects-page-prev'));
  expect(await screen.findByTestId('projects-page-info')).toHaveTextContent('1–20 из 45');
  expect(screen.getByTestId('projects-page-prev')).toBeDisabled();
});

test('пагинация не показывается, когда проектов не больше страницы', async () => {
  mocks.listProjects.mockResolvedValue({ items: [project(1)], total: 1 });
  renderPage();
  await screen.findByTestId('projects-list');
  expect(screen.queryByTestId('projects-page-prev')).not.toBeInTheDocument();
  expect(screen.queryByTestId('projects-page-next')).not.toBeInTheDocument();
});

test('«Завершить» — updateProject со статусом done и перезагрузка списка', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockResolvedValue({ items: [project(5, { status: 'active' })], total: 1 });
  mocks.updateProject.mockResolvedValue(project(5, { status: 'done' }));
  renderPage();
  await screen.findByTestId('projects-list');
  await user.click(screen.getByTestId('project-card-toggle-status'));
  await waitFor(() => expect(mocks.updateProject).toHaveBeenCalledWith(5, { status: 'done' }));
  await waitFor(() => expect(mocks.listProjects).toHaveBeenCalledTimes(2));
});

test('«Возобновить» — updateProject со статусом active у завершённого проекта', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockResolvedValue({ items: [project(5, { status: 'done' })], total: 1 });
  mocks.updateProject.mockResolvedValue(project(5, { status: 'active' }));
  renderPage();
  await screen.findByTestId('projects-list');
  expect(screen.getByTestId('project-card-toggle-status')).toHaveTextContent('Возобновить');
  await user.click(screen.getByTestId('project-card-toggle-status'));
  await waitFor(() => expect(mocks.updateProject).toHaveBeenCalledWith(5, { status: 'active' }));
});

test('«Удалить» — подтверждение через ConfirmDialog, confirm-ok удаляет проект', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockResolvedValue({ items: [project(5)], total: 1 });
  mocks.deleteProject.mockResolvedValue(undefined);
  renderPage();
  await screen.findByTestId('projects-list');
  await user.click(screen.getByTestId('project-card-delete'));
  expect(screen.getByTestId('confirm-dialog')).toHaveTextContent('Удалить проект?');
  await user.click(screen.getByTestId('confirm-ok'));
  await waitFor(() => expect(mocks.deleteProject).toHaveBeenCalledWith(5));
  await waitFor(() => expect(mocks.listProjects).toHaveBeenCalledTimes(2));
});

test('«Удалить» — confirm-cancel закрывает диалог, deleteProject не вызван', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockResolvedValue({ items: [project(5)], total: 1 });
  renderPage();
  await screen.findByTestId('projects-list');
  await user.click(screen.getByTestId('project-card-delete'));
  await user.click(screen.getByTestId('confirm-cancel'));
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();
  expect(mocks.deleteProject).not.toHaveBeenCalled();
});

test('ошибка списка — error-message с кнопкой «Повторить», повтор запрашивает снова', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockRejectedValueOnce(serverError('Сеть недоступна'));
  mocks.listProjects.mockResolvedValue({ items: [project(1)], total: 1 });
  renderPage();
  expect(await screen.findByTestId('error-message')).toBeInTheDocument();
  expect(screen.getByTestId('error-message')).toHaveTextContent('Сеть недоступна');
  await user.click(screen.getByTestId('feedback-retry'));
  expect(await screen.findByTestId('projects-list')).toBeInTheDocument();
  expect(mocks.listProjects).toHaveBeenCalledTimes(2);
});

test('ошибка действия «Завершить» — error-message, список не перезагружается', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockResolvedValue({ items: [project(5)], total: 1 });
  mocks.updateProject.mockRejectedValue(serverError('Сервер недоступен'));
  renderPage();
  await screen.findByTestId('projects-list');
  await user.click(screen.getByTestId('project-card-toggle-status'));
  expect(await screen.findByTestId('error-message')).toHaveTextContent('Сервер недоступен');
  expect(mocks.listProjects).toHaveBeenCalledTimes(1);
});

test('отменённый запрос (isCancel) не показывает ошибку страницы', async () => {
  // axios.isCancel распознаёт ошибку по флагу __CANCEL__ (как CanceledError).
  const cancelled = new Error('canceled');
  cancelled.__CANCEL__ = true;
  mocks.listProjects.mockRejectedValue(cancelled);
  renderPage();
  await waitFor(() => expect(mocks.listProjects).toHaveBeenCalled());
  expect(screen.queryByTestId('error-message')).not.toBeInTheDocument();
  expect(screen.getByTestId('projects-loading')).toBeInTheDocument();
});
