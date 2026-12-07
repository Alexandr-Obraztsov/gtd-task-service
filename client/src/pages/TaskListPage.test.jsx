// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CanceledError } from 'axios';
import { Route, Routes, useLocation } from 'react-router-dom';
import TaskListPage from './TaskListPage';

const mocks = vi.hoisted(() => ({
  listTasks: vi.fn(),
  createTask: vi.fn(),
  deleteTask: vi.fn(),
  patchTask: vi.fn(),
  listContexts: vi.fn(),
  listProjects: vi.fn(),
}));

vi.mock('../api/tasks', () => ({ listTasks: mocks.listTasks, createTask: mocks.createTask, deleteTask: mocks.deleteTask, patchTask: mocks.patchTask }));
vi.mock('../api/contexts', () => ({ listContexts: mocks.listContexts }));
vi.mock('../api/projects', () => ({ listProjects: mocks.listProjects }));

// Debounce покрыт собственным тестом хука; здесь поиск проверяем без задержки.
vi.mock('../hooks/useDebouncedValue', () => ({
  useDebouncedValue: (value) => value,
}));

const PAGE = {
  items: [
    { id: 1, title: 'Первая задача', notes: '', status: 'inbox', dueDate: null, contextId: 3 },
    { id: 2, title: 'Вторая задача', notes: '', status: 'next', dueDate: null, contextId: null, projectId: 7 },
  ],
  total: 2,
};

// Проба URL: показывает текущую строку запроса, чтобы тесты проверяли синхронизацию фильтров.
function SearchProbe() {
  const { search } = useLocation();
  return <span data-testid="route-search">{search}</span>;
}

function renderList(route = '/tasks', { user } = {}) {
  return renderWithProviders(
    <Routes>
      <Route
        path="/tasks"
        element={
          <>
            <SearchProbe />
            <TaskListPage />
          </>
        }
      />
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
  mocks.listProjects.mockReset().mockResolvedValue({ items: [{ id: 7, name: 'Проект А' }], total: 1 });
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

test('tasks-quick-add-submit — задача появляется в списке, черновик очищается после успешного ответа', async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByText('Первая задача');
  await user.type(screen.getByTestId('tasks-quick-add-input'), 'Быстрая задача');
  await user.click(screen.getByTestId('tasks-quick-add-submit'));
  // Черновик заменён сохранённой задачей (ссылкой), поле очищено.
  await waitFor(() => expect(screen.getByTestId('tasks-quick-add-input')).toHaveValue(''));
  expect(screen.getByRole('link', { name: 'Быстрая задача' })).toHaveAttribute('href', '/tasks/99');
  expect(screen.getByText('Всего: 3')).toBeInTheDocument();
});

test('tasks-quick-add-input — при ошибке добавления черновик остаётся в поле', async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByText('Первая задача');
  mocks.createTask.mockRejectedValueOnce(new Error('сеть недоступна'));
  await user.type(screen.getByTestId('tasks-quick-add-input'), 'Быстрая задача');
  await user.click(screen.getByTestId('tasks-quick-add-submit'));
  await screen.findByRole('alert');
  expect(screen.getByTestId('tasks-quick-add-input')).toHaveValue('Быстрая задача');
  expect(screen.queryByTestId('tasks-inbox-notice')).not.toBeInTheDocument();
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

test('tasks-search-input — длина ввода ограничена 100 символами', () => {
  renderList();
  expect(screen.getByTestId('tasks-search-input')).toHaveAttribute('maxLength', '100');
});

test('tasks-contexts-retry — ошибка загрузки контекстов показывается и повтор запрашивает их снова', async () => {
  const user = userEvent.setup();
  mocks.listContexts.mockReset().mockRejectedValueOnce(new Error('сеть недоступна')).mockResolvedValue([{ id: 3, name: 'Дом' }]);
  renderList();
  expect(await screen.findByTestId('tasks-contexts-error')).toHaveTextContent('Не удалось загрузить контексты.');
  expect(screen.queryByRole('option', { name: 'Дом' })).not.toBeInTheDocument();

  await user.click(screen.getByTestId('tasks-contexts-retry'));
  expect(await screen.findByRole('option', { name: 'Дом' })).toBeInTheDocument();
  expect(screen.queryByTestId('tasks-contexts-error')).not.toBeInTheDocument();
});

test('tasks-status-filter — выбор статуса перезапрашивает список со статусом', async () => {
  renderList();
  await screen.findByText('Первая задача');
  fireEvent.change(screen.getByTestId('tasks-status-filter'), { target: { value: 'next' } });
  await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'next', offset: 0 }), expect.anything()));
  expect(screen.getByRole('option', { name: 'Все статусы' }).value).toBe('');
});

test('tasks-inbox-notice — при активном фильтре новая задача не вставляется, показана заметка со ссылкой на /inbox', async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByText('Первая задача');
  fireEvent.change(screen.getByTestId('tasks-status-filter'), { target: { value: 'next' } });
  await screen.findByText('Вторая задача');
  await user.type(screen.getByTestId('tasks-quick-add-input'), 'Быстрая задача');
  await user.click(screen.getByTestId('tasks-quick-add-submit'));

  const notice = await screen.findByTestId('tasks-inbox-notice');
  expect(notice).toHaveTextContent('Задача добавлена во входящие');
  expect(screen.getByTestId('tasks-inbox-notice-link')).toHaveAttribute('href', '/inbox');
  expect(screen.queryByText('Быстрая задача')).not.toBeInTheDocument(); // в отфильтрованный список не попала
  expect(mocks.createTask).toHaveBeenCalledWith({ title: 'Быстрая задача' });
  expect(screen.getByText('Всего: 2')).toBeInTheDocument();

  // Сброс фильтра перезагружает список, заметка исчезает.
  fireEvent.change(screen.getByTestId('tasks-status-filter'), { target: { value: '' } });
  await screen.findByText('Первая задача');
  expect(screen.queryByTestId('tasks-inbox-notice')).not.toBeInTheDocument();
});

test('tasks-inbox-notice — без фильтров заметки нет, задача вставляется в список', async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByText('Первая задача');
  await user.type(screen.getByTestId('tasks-quick-add-input'), 'Быстрая задача');
  await user.click(screen.getByTestId('tasks-quick-add-submit'));
  await waitFor(() => expect(screen.getByTestId('tasks-quick-add-input')).toHaveValue(''));
  expect(screen.queryByTestId('tasks-inbox-notice')).not.toBeInTheDocument();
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

test('после удаления последней задачи на странице происходит автоматический переход назад', async () => {
  const user = userEvent.setup();
  // Страница 2 содержит единственную задачу: её удаление опустошает страницу.
  mocks.listTasks.mockReset().mockImplementation((params) => {
    const firstPage = Array.from({ length: 20 }, (_, index) => ({
      id: index + 1,
      title: `Задача ${index + 1}`,
      notes: '',
      status: 'inbox',
      dueDate: null,
      contextId: null,
    }));
    return params.offset === 0
      ? Promise.resolve({ items: firstPage, total: 21 })
      : Promise.resolve({ items: [{ id: 21, title: 'Последняя на странице', notes: '', status: 'inbox', dueDate: null, contextId: null }], total: 21 });
  });
  renderList('/tasks', { user: { id: 1, email: 'admin@gtd.local', role: 'admin' } });
  await screen.findByText('Задача 1');
  await user.click(screen.getByTestId('tasks-pager-next'));
  await screen.findByText('Последняя на странице');

  await user.click(screen.getByTestId('task-item-delete'));
  await user.click(await screen.findByTestId('confirm-ok'));

  // Вызовы listTasks: страница 1 (offset 0), страница 2 (offset 20), автоматический откат (offset 0).
  await waitFor(() => expect(mocks.listTasks).toHaveBeenCalledTimes(3));
  expect(mocks.listTasks.mock.calls[2][0]).toEqual(expect.objectContaining({ offset: 0 }));
  expect(await screen.findByText('Задача 1')).toBeInTheDocument(); // снова видна первая страница
  expect(screen.getByText('Страница 1 из 2')).toBeInTheDocument();
});

test('tasks-empty-create — пустой список без фильтров предлагает создать задачу', async () => {
  const user = userEvent.setup();
  mocks.listTasks.mockReset().mockImplementation(listTasksPage({ items: [], total: 0 }));
  renderList();
  await screen.findByText('Задач пока нет');
  expect(screen.getByText('Добавьте первую задачу в форме выше или создайте подробную задачу.')).toBeInTheDocument();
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
  expect(await screen.findByTestId('task-item-context')).toHaveTextContent('Дом');
});

test('удаление из списка администратором требует подтверждения: «Отмена» не удаляет, «Подтвердить» удаляет', async () => {
  const user = userEvent.setup();
  renderList('/tasks', { user: { id: 1, email: 'admin@gtd.local', role: 'admin' } });
  await screen.findByText('Первая задача');

  await user.click(screen.getAllByTestId('task-item-delete')[0]);
  const dialog = await screen.findByTestId('confirm-dialog');
  expect(dialog).toHaveAttribute('role', 'dialog');
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByTestId('confirm-cancel')).toHaveFocus();

  await user.click(screen.getByTestId('confirm-cancel'));
  expect(mocks.deleteTask).not.toHaveBeenCalled();
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();
  expect(screen.getByText('Первая задача')).toBeInTheDocument();

  await user.click(screen.getAllByTestId('task-item-delete')[0]);
  await user.click(await screen.findByTestId('confirm-ok'));
  await waitFor(() => expect(mocks.deleteTask).toHaveBeenCalledWith(1));
  await waitFor(() => expect(screen.queryByText('Первая задача')).not.toBeInTheDocument());
});

describe('синхронизация фильтров с параметрами URL', () => {
  test('пресет навигации ?status=next — список фильтруется, select показывает статус', async () => {
    renderList('/tasks?status=next');
    await screen.findByText('Первая задача');
    expect(mocks.listTasks).toHaveBeenCalledWith(expect.objectContaining({ status: 'next', offset: 0 }), expect.anything());
    expect(screen.getByTestId('tasks-status-filter')).toHaveValue('next');
    expect(screen.getByTestId('route-search')).toHaveTextContent('status=next');
  });

  test('пресет ?q=вторая — поле поиска заполнено значением из URL, список отфильтрован', async () => {
    renderList('/tasks?q=вторая');
    await screen.findByText('Вторая задача');
    expect(screen.getByTestId('tasks-search-input')).toHaveValue('вторая');
    expect(mocks.listTasks).toHaveBeenCalledWith(expect.objectContaining({ q: 'вторая', offset: 0 }), expect.anything());
  });

  test('?page=2 — загружается третья страница (offset 40), пагинация показывает страницу 3', async () => {
    mocks.listTasks.mockReset().mockImplementation(listTasksPage({ ...PAGE, total: 100 }));
    renderList('/tasks?page=2');
    await screen.findByText('Первая задача');
    expect(mocks.listTasks).toHaveBeenCalledWith(expect.objectContaining({ offset: 40 }), expect.anything());
    expect(screen.getByText('Страница 3 из 5')).toBeInTheDocument();
  });

  test('tasks-context-filter — выбор контекста пишет contextId в URL и перезапрашивает список', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByText('Первая задача');
    await user.selectOptions(screen.getByTestId('tasks-context-filter'), '3');
    await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ contextId: 3, offset: 0 }), expect.anything()));
    expect(screen.getByTestId('route-search')).toHaveTextContent('contextId=3');
    expect(screen.getByTestId('tasks-context-filter')).toHaveValue('3');
  });

  test('tasks-project-filter — выбор проекта пишет projectId в URL и перезапрашивает список', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByText('Первая задача');
    await user.selectOptions(screen.getByTestId('tasks-project-filter'), '7');
    await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: 7, offset: 0 }), expect.anything()));
    expect(screen.getByTestId('route-search')).toHaveTextContent('projectId=7');
    expect(screen.getByTestId('tasks-project-filter')).toHaveValue('7');
  });

  test('смена фильтра сбрасывает страницу: со второй страницы на первую', async () => {
    const user = userEvent.setup();
    mocks.listTasks.mockReset().mockImplementation(listTasksPage({ ...PAGE, total: 45 }));
    renderList('/tasks?page=1');
    await screen.findByText('Первая задача');
    expect(screen.getByText('Страница 2 из 3')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('tasks-status-filter'), { target: { value: 'next' } });
    await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'next', offset: 0 }), expect.anything()));
    expect(screen.getByText('Страница 1 из 3')).toBeInTheDocument();
    expect(screen.getByTestId('route-search').textContent).not.toContain('page=');
  });

  test('сброс фильтра статуса убирает status из URL', async () => {
    const user = userEvent.setup();
    renderList('/tasks?status=next');
    await screen.findByText('Первая задача');
    fireEvent.change(screen.getByTestId('tasks-status-filter'), { target: { value: '' } });
    await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ status: '', offset: 0 }), expect.anything()));
    expect(screen.getByTestId('route-search').textContent).not.toContain('status');
  });
});

describe('проекты и просрочка в списке', () => {
  test('имя проекта подставляется в строку, ссылка ведёт на карточку проекта', async () => {
    renderList();
    const link = await screen.findByTestId('task-item-project');
    expect(link).toHaveTextContent('Проект А');
    expect(link).toHaveAttribute('href', '/projects/7');
  });

  test('task-item-overdue — просроченная задача в списке помечена и подписана датой', async () => {
    const overduePage = {
      items: [{ id: 3, title: 'Просрочка', notes: '', status: 'next', dueDate: '2000-01-01T10:00:00.000Z', contextId: null }],
      total: 1,
    };
    mocks.listTasks.mockReset().mockImplementation(listTasksPage(overduePage));
    renderList();
    expect(await screen.findByText('Просрочка')).toBeInTheDocument();
    expect(screen.getByTestId('task-item-overdue')).toHaveTextContent('Просрочено:');
    const row = screen.getByText('Просрочка').closest('li');
    expect(row).toHaveClass('task-item--overdue');
  });

  test('tasks-projects-retry — ошибка загрузки проектов показывается, повтор загружает их заново', async () => {
    const user = userEvent.setup();
    mocks.listProjects.mockReset().mockRejectedValueOnce(new Error('сеть недоступна')).mockResolvedValue({ items: [{ id: 7, name: 'Проект А' }], total: 1 });
    renderList();
    expect(await screen.findByTestId('tasks-projects-error')).toHaveTextContent('Не удалось загрузить проекты.');
    expect(screen.queryByRole('option', { name: 'Проект А' })).not.toBeInTheDocument();

    await user.click(screen.getByTestId('tasks-projects-retry'));
    expect(await screen.findByRole('option', { name: 'Проект А' })).toBeInTheDocument();
    expect(screen.queryByTestId('tasks-projects-error')).not.toBeInTheDocument();
  });
});
