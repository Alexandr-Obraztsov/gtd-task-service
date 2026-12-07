// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import TaskDetailsPage from './TaskDetailsPage';

const mocks = vi.hoisted(() => ({
  getTask: vi.fn(),
  deleteTask: vi.fn(),
  listContexts: vi.fn(),
  listProjects: vi.fn(),
}));

vi.mock('../api/tasks', () => ({ getTask: mocks.getTask, deleteTask: mocks.deleteTask }));
vi.mock('../api/contexts', () => ({ listContexts: mocks.listContexts }));
vi.mock('../api/projects', () => ({ listProjects: mocks.listProjects }));

// Срок в будущем: обычная задача не просрочена.
const TASK = {
  id: 5,
  title: 'Задача пять',
  notes: 'Текст заметок',
  status: 'next',
  dueDate: '2100-06-01T10:00:00.000Z',
  remindAt: '2100-05-31T09:00:00.000Z',
  contextId: 3,
  projectId: 7,
  waitingFor: 'Ивана',
  completedAt: null,
  createdAt: '2026-05-01T08:00:00.000Z',
  updatedAt: '2026-05-02T08:00:00.000Z',
};

function renderDetails(user = { id: 1, email: 'admin@gtd.local', role: 'admin' }, route = '/tasks/5') {
  return renderWithProviders(
    <Routes>
      <Route path="/tasks/:id" element={<TaskDetailsPage />} />
      <Route path="/tasks" element={<div>страница-задач</div>} />
      <Route path="/tasks/:id/edit" element={<div>страница-редактирования</div>} />
    </Routes>,
    { user, route },
  );
}

function errorWith(status, code = 'NOT_FOUND', message = 'Задача не найдена') {
  return { response: { status, data: { error: { code, message, details: [] } } } };
}

beforeEach(() => {
  mocks.getTask.mockReset().mockResolvedValue(TASK);
  mocks.listContexts.mockReset().mockResolvedValue([{ id: 3, name: 'Дом' }]);
  mocks.listProjects.mockReset().mockResolvedValue({ items: [{ id: 7, name: 'Проект А' }], total: 1 });
  mocks.deleteTask.mockReset().mockResolvedValue();
});

test('task-details-back — ссылка на список задач в обычной ветке', async () => {
  const user = userEvent.setup();
  renderDetails();
  const link = await screen.findByTestId('task-details-back');
  expect(link).toHaveAttribute('href', '/tasks');
  await user.click(link);
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('task-details-back — та же ссылка в ветке ошибки (404), дублей нет', async () => {
  const user = userEvent.setup();
  mocks.getTask.mockRejectedValueOnce(errorWith(404));
  renderDetails();
  const link = await screen.findByTestId('task-details-back');
  expect(link).toHaveAttribute('href', '/tasks');
  expect(screen.getAllByTestId('task-details-back')).toHaveLength(1); // блок «← К списку задач» один
  await user.click(link);
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('ошибка 404 — «Повторить» не показывается', async () => {
  mocks.getTask.mockRejectedValueOnce(errorWith(404));
  renderDetails();
  expect(await screen.findByRole('alert')).toHaveTextContent('Задача не найдена');
  expect(screen.queryByTestId('feedback-retry')).not.toBeInTheDocument();
});

test('ошибка 403 (чужая задача) — «Повторить» тоже не показывается', async () => {
  mocks.getTask.mockRejectedValueOnce(errorWith(403, 'FOREIGN_RESOURCE', 'Чужая задача'));
  renderDetails();
  expect(await screen.findByRole('alert')).toHaveTextContent('Чужая задача');
  expect(screen.queryByTestId('feedback-retry')).not.toBeInTheDocument();
});

test('ошибка 500 — «Повторить» перезапускает загрузку', async () => {
  const user = userEvent.setup();
  mocks.getTask.mockRejectedValueOnce(errorWith(500, 'HTTP_ERROR', 'Ошибка сервера (500)'));
  renderDetails();
  await screen.findByRole('alert');
  await user.click(screen.getByTestId('feedback-retry'));
  expect(await screen.findByText('Задача пять')).toBeInTheDocument();
  expect(mocks.getTask).toHaveBeenCalledTimes(2);
});

test('task-details-edit — ссылка на редактирование этой задачи', async () => {
  const user = userEvent.setup();
  renderDetails();
  const link = await screen.findByTestId('task-details-edit');
  expect(link).toHaveAttribute('href', '/tasks/5/edit');
  await user.click(link);
  expect(await screen.findByText('страница-редактирования')).toBeInTheDocument();
});

test('task-details-delete — подтверждение в ConfirmDialog и удаление переводят на список', async () => {
  const user = userEvent.setup();
  renderDetails();
  await user.click(await screen.findByTestId('task-details-delete'));

  const dialog = await screen.findByTestId('confirm-dialog');
  expect(dialog).toHaveAttribute('role', 'dialog');
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByTestId('confirm-cancel')).toHaveFocus();

  await user.click(screen.getByTestId('confirm-ok'));
  expect(mocks.deleteTask).toHaveBeenCalledTimes(1);
  expect(mocks.deleteTask).toHaveBeenCalledWith('5');
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('task-details-delete — «Отмена» и Escape не удаляют', async () => {
  const user = userEvent.setup();
  renderDetails();
  await user.click(await screen.findByTestId('task-details-delete'));
  expect(await screen.findByTestId('confirm-dialog')).toBeInTheDocument();
  await user.click(screen.getByTestId('confirm-cancel'));
  expect(mocks.deleteTask).not.toHaveBeenCalled();
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();

  await user.click(await screen.findByTestId('task-details-delete'));
  expect(await screen.findByTestId('confirm-dialog')).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(mocks.deleteTask).not.toHaveBeenCalled();
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();
});

test('task-details-delete — кнопка не показывается пользователю с ролью user', async () => {
  renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
  expect(await screen.findByText('Задача пять')).toBeInTheDocument();
  expect(screen.queryByTestId('task-details-delete')).not.toBeInTheDocument();
});

test('task-details-delete — ошибка удаления показывает сообщение, диалог закрыт', async () => {
  const user = userEvent.setup();
  mocks.deleteTask.mockRejectedValueOnce(errorWith(500, 'HTTP_ERROR', 'Ошибка сервера (500)'));
  renderDetails();
  await user.click(await screen.findByTestId('task-details-delete'));
  await user.click(await screen.findByTestId('confirm-ok'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка сервера (500)');
  expect(screen.getByText('Задача пять')).toBeInTheDocument();
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();
});

test('карточка показывает заметки, имя контекста и даты', async () => {
  renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
  expect(await screen.findByText('Задача пять')).toBeInTheDocument();
  expect(screen.getByText('Текст заметок')).toBeInTheDocument();
  expect(screen.getByText('Дом')).toBeInTheDocument();
  expect(screen.getByText('Следующие')).toBeInTheDocument();
});

describe('проект, ожидание, выполнение и просрочка в карточке', () => {
  test('task-details-project — ссылка на карточку проекта с именем', async () => {
    renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    const link = await screen.findByTestId('task-details-project');
    expect(link).toHaveAttribute('href', '/projects/7');
    expect(link).toHaveTextContent('Проект А');
  });

  test('task-details-project — без проекта в карточке прочерк', async () => {
    mocks.getTask.mockReset().mockResolvedValue({ ...TASK, projectId: null });
    renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    await screen.findByText('Задача пять');
    expect(screen.queryByTestId('task-details-project')).not.toBeInTheDocument();
    const projectRow = screen.getByText('Проект').nextElementSibling;
    expect(projectRow).toHaveTextContent('—');
  });

  test('task-details-project — без загруженного имени проекта показывается резервная подпись', async () => {
    mocks.listProjects.mockReset().mockResolvedValue({ items: [], total: 0 });
    renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    const link = await screen.findByTestId('task-details-project');
    expect(link).toHaveTextContent('Проект #7');
    expect(link).toHaveAttribute('href', '/projects/7');
  });

  test('task-details-waiting — «Ждём» показывает waitingFor, пустое поле — прочерк', async () => {
    const first = renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    expect(await screen.findByTestId('task-details-waiting')).toHaveTextContent('Ивана');
    first.unmount();

    mocks.getTask.mockReset().mockResolvedValue({ ...TASK, waitingFor: null });
    renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    expect(await screen.findByTestId('task-details-waiting')).toHaveTextContent('—');
  });

  test('task-details-completed — «Выполнено» показывает дату завершения, без неё — прочерк', async () => {
    const completedAt = new Date(2026, 10, 20, 15, 45).toISOString();
    mocks.getTask.mockReset().mockResolvedValue({ ...TASK, status: 'done', completedAt });
    const first = renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    expect(await screen.findByTestId('task-details-completed')).toHaveTextContent('2026');
    first.unmount();

    mocks.getTask.mockReset().mockResolvedValue({ ...TASK, completedAt: null });
    renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    expect(await screen.findByTestId('task-details-completed')).toHaveTextContent('—');
  });

  test('task-details-overdue — незавершённая задача с прошлым сроком помечена датой просрочки', async () => {
    mocks.getTask.mockReset().mockResolvedValue({ ...TASK, dueDate: '2000-01-01T10:00:00.000Z' });
    renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    const badge = await screen.findByTestId('task-details-overdue');
    expect(badge).toHaveTextContent('Просрочено:');
    expect(badge).toHaveTextContent('2000');
  });

  test('task-details-overdue — выполненная задача не помечается просроченной', async () => {
    const completedAt = new Date(2026, 10, 20, 15, 45).toISOString();
    mocks.getTask.mockReset().mockResolvedValue({ ...TASK, status: 'done', dueDate: '2000-01-01T10:00:00.000Z', completedAt });
    renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    await screen.findByTestId('task-details-completed');
    expect(screen.queryByTestId('task-details-overdue')).not.toBeInTheDocument();
  });

  test('task-details-overdue — будущий срок не помечается', async () => {
    renderDetails({ id: 2, email: 'user@gtd.local', role: 'user' });
    await screen.findByText('Задача пять');
    expect(screen.queryByTestId('task-details-overdue')).not.toBeInTheDocument();
  });
});

test('загрузка — спиннер «Загружаем задачу…»', () => {
  mocks.getTask.mockReturnValueOnce(new Promise(() => {}));
  renderDetails();
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем задачу…');
});
