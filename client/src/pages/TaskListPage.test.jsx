// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CanceledError } from 'axios';
import { Route, Routes } from 'react-router-dom';
import TaskListPage from './TaskListPage';

const mocks = vi.hoisted(() => ({
  listTasks: vi.fn(),
  createTask: vi.fn(),
  deleteTask: vi.fn(),
  patchTask: vi.fn(),
  listContexts: vi.fn(),
}));

vi.mock('../api/tasks', () => ({ listTasks: mocks.listTasks, createTask: mocks.createTask, deleteTask: mocks.deleteTask, patchTask: mocks.patchTask }));
vi.mock('../api/contexts', () => ({ listContexts: mocks.listContexts }));

// Debounce покрыт собственным тестом хука; здесь поиск проверяем без задержки.
vi.mock('../hooks/useDebouncedValue', () => ({
  useDebouncedValue: (value) => value,
}));

const PAGE = {
  items: [
    { id: 1, title: 'Первая задача', notes: '', status: 'inbox', dueDate: null, contextId: 3 },
    { id: 2, title: 'Вторая задача', notes: '', status: 'next', dueDate: null, contextId: null },
  ],
  total: 2,
};

function renderList(route = '/tasks', { user } = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/tasks" element={<TaskListPage />} />
      <Route path="/tasks/new" element={<div>страница-новой-задачи</div>} />
    </Routes>,
    { route, user },
  );
}

// Реальный axios при отмене бросает CanceledError; подмена повторяет это поведение.
function listTasksPage(page = PAGE) {
  return (params, signal) => {
    if (signal?.aborted) return Promise.reject(new CanceledError());
    return Promise.resolve(typeof page === 'function' ? page(params) : page);
  };
}

beforeEach(() => {
  mocks.listTasks.mockReset().mockImplementation(listTasksPage());
  mocks.createTask.mockReset().mockResolvedValue({ id: 99, title: 'Быстрая задача', notes: '', status: 'inbox', dueDate: null, contextId: null });
  mocks.deleteTask.mockReset().mockResolvedValue();
  mocks.patchTask.mockReset();
  mocks.listContexts.mockReset().mockResolvedValue([{ id: 3, name: 'Дом' }]);
});

test('tasks-new-task-link — ведёт на форму новой задачи', async () => {
  const user = userEvent.setup();
  renderList();
  const link = await screen.findByTestId('tasks-new-task-link');
  expect(link).toHaveAttribute('href', '/tasks/new');
  await user.click(link);
  expect(await screen.findByText('страница-новой-задачи')).toBeInTheDocument();
});

test('tasks-quick-add-form — форма быстрого добавления отображается', async () => {
  renderList();
  expect(await screen.findByTestId('tasks-quick-add-form')).toBeInTheDocument();
});

test('tasks-quick-add-input — принимает ввод', async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByText('Первая задача');
  await user.type(screen.getByTestId('tasks-quick-add-input'), 'Быстрая задача');
  expect(screen.getByTestId('tasks-quick-add-input')).toHaveValue('Быстрая задача');
});

test('tasks-quick-add-submit — пустой черновик не отправляется, после ввода кнопка доступна', async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByText('Первая задача');
  expect(screen.getByTestId('tasks-quick-add-submit')).toBeDisabled();
  await user.type(screen.getByTestId('tasks-quick-add-input'), '   ');
  expect(screen.getByTestId('tasks-quick-add-submit')).toBeDisabled();
  await user.type(screen.getByTestId('tasks-quick-add-input'), 'Быстрая задача');
  expect(screen.getByTestId('tasks-quick-add-submit')).toBeEnabled();
  await user.click(screen.getByTestId('tasks-quick-add-submit'));
  expect(mocks.createTask).toHaveBeenCalledTimes(1);
  expect(mocks.createTask).toHaveBeenCalledWith({ title: 'Быстрая задача' });
});

test('tasks-quick-add-submit — задача появляется в списке, черновик очищается', async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByText('Первая задача');
  await user.type(screen.getByTestId('tasks-quick-add-input'), 'Быстрая задача');
  await user.click(screen.getByTestId('tasks-quick-add-submit'));
  expect(await screen.findByText('Быстрая задача')).toBeInTheDocument();
  expect(screen.getByTestId('tasks-quick-add-input')).toHaveValue('');
  expect(screen.getByText('Всего: 3')).toBeInTheDocument();
});

test('ошибка добавления — баннер с сообщением сервера', async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByText('Первая задача');
  mocks.createTask.mockRejectedValueOnce({
    response: { status: 400, data: { error: { code: 'VALIDATION_ERROR', message: 'Название не может быть пустым', details: [] } } },
  });
  await user.type(screen.getByTestId('tasks-quick-add-input'), 'Быстрая задача');
  await user.click(screen.getByTestId('tasks-quick-add-submit'));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Название не может быть пустым');
});

test('tasks-mutation-error-dismiss — «Закрыть» убирает баннер ошибки', async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByText('Первая задача');
  mocks.createTask.mockRejectedValueOnce(new Error('сеть недоступна'));
  await user.type(screen.getByTestId('tasks-quick-add-input'), 'Быстрая задача');
  await user.click(screen.getByTestId('tasks-quick-add-submit'));
  await screen.findByRole('alert');
  await user.click(screen.getByTestId('tasks-mutation-error-dismiss'));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('tasks-search-input — поиск перезапрашивает список с q', async () => {
  renderList();
  await screen.findByText('Первая задача');
  fireEvent.change(screen.getByTestId('tasks-search-input'), { target: { value: 'вторая' } });
  await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'вторая', offset: 0 }), expect.anything()));
});

test('tasks-status-filter — выбор статуса перезапрашивает список со статусом', async () => {
  renderList();
  await screen.findByText('Первая задача');
  fireEvent.change(screen.getByTestId('tasks-status-filter'), { target: { value: 'next' } });
  await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'next', offset: 0 }), expect.anything()));
  expect(screen.getByRole('option', { name: 'Все статусы' }).value).toBe('');
});

test('tasks-pager-next — «Вперёд» запрашивает следующую страницу (offset 20)', async () => {
  const user = userEvent.setup();
  // Пагинация появляется только когда total > 20.
  mocks.listTasks.mockReset().mockImplementation(listTasksPage({ ...PAGE, total: 45 }));
  renderList();
  await screen.findByText('Первая задача');
  expect(screen.getByText('Страница 1 из 3')).toBeInTheDocument();
  expect(screen.getByTestId('tasks-pager-prev')).toBeDisabled();
  await user.click(screen.getByTestId('tasks-pager-next'));
  await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 20 }), expect.anything()));
  expect(await screen.findByText('Страница 2 из 3')).toBeInTheDocument();
});

test('tasks-pager-prev — «Назад» возвращает на предыдущую страницу (offset 0)', async () => {
  const user = userEvent.setup();
  mocks.listTasks.mockReset().mockImplementation(listTasksPage({ ...PAGE, total: 45 }));
  renderList();
  await screen.findByText('Первая задача');
  await user.click(screen.getByTestId('tasks-pager-next'));
  await screen.findByText('Страница 2 из 3');
  await user.click(screen.getByTestId('tasks-pager-prev'));
  await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0 }), expect.anything()));
  expect(await screen.findByText('Страница 1 из 3')).toBeInTheDocument();
  expect(screen.getByTestId('tasks-pager-next')).toBeEnabled();
});

test('tasks-empty-create — пустой список без фильтров предлагает создать задачу', async () => {
  const user = userEvent.setup();
  mocks.listTasks.mockReset().mockImplementation(listTasksPage({ items: [], total: 0 }));
  renderList();
  await screen.findByText('Задач пока нет');
  const link = screen.getByTestId('tasks-empty-create');
  expect(link).toHaveAttribute('href', '/tasks/new');
  await user.click(link);
  expect(await screen.findByText('страница-новой-задачи')).toBeInTheDocument();
});

test('пустой список с фильтром — «Ничего не найдено», ссылки создания нет', async () => {
  mocks.listTasks.mockReset().mockImplementation(listTasksPage({ items: [], total: 0 }));
  renderList();
  await screen.findByText('Задач пока нет');
  fireEvent.change(screen.getByTestId('tasks-search-input'), { target: { value: 'вторая' } });
  await screen.findByText('Ничего не найдено');
  expect(screen.queryByTestId('tasks-empty-create')).not.toBeInTheDocument();
});

test('загрузка — спиннер «Загружаем задачи…», пока список пуст', () => {
  mocks.listTasks.mockReset().mockImplementation(() => new Promise(() => {}));
  renderList();
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем задачи…');
});

test('ошибка загрузки — сообщение и «Повторить», повтор перезапрашивает список', async () => {
  const user = userEvent.setup();
  mocks.listTasks.mockReset().mockRejectedValueOnce(new Error('сеть недоступна')).mockImplementation(listTasksPage());
  renderList();
  await screen.findByRole('alert');
  await user.click(screen.getByTestId('feedback-retry'));
  expect(await screen.findByText('Первая задача')).toBeInTheDocument();
  expect(mocks.listTasks).toHaveBeenCalledTimes(2);
});

test('имена контекстов подставляются в строки списка', async () => {
  renderList();
  expect(await screen.findByText('Дом')).toBeInTheDocument();
});
