// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CanceledError } from 'axios';
import { Route, Routes } from 'react-router-dom';
import InboxPage from './InboxPage';

const mocks = vi.hoisted(() => ({
  listTasks: vi.fn(),
  patchTask: vi.fn(),
  deleteTask: vi.fn(),
  listContexts: vi.fn(),
  listProjects: vi.fn(),
}));

vi.mock('../api/tasks', () => ({ listTasks: mocks.listTasks, patchTask: mocks.patchTask, deleteTask: mocks.deleteTask }));
vi.mock('../api/contexts', () => ({ listContexts: mocks.listContexts }));
vi.mock('../api/projects', () => ({ listProjects: mocks.listProjects }));

const PAGE = {
  items: [
    { id: 1, title: 'Первая входящая', notes: '', status: 'inbox', dueDate: null, contextId: 3, projectId: null },
    { id: 2, title: 'Вторая входящая', notes: '', status: 'inbox', dueDate: null, contextId: null, projectId: 7 },
  ],
  total: 2,
};

// Строки входящих повторяют одинаковые action-testid: действия ищем внутри строки задачи.
function rowOf(title = 'Первая входящая') {
  return screen.getByText(title).closest('li');
}

function renderInbox(route = '/inbox', { user } = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/inbox" element={<InboxPage />} />
      <Route path="/tasks" element={<div>страница-задач</div>} />
      <Route path="/tasks/:id" element={<div>карточка-задачи</div>} />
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
  window.history.replaceState(null, '', '/');
  mocks.listTasks.mockReset().mockImplementation(listTasksPage());
  mocks.patchTask.mockReset().mockImplementation((id, changes) => Promise.resolve({ ...PAGE.items.find((task) => task.id === id), ...changes }));
  mocks.deleteTask.mockReset().mockResolvedValue();
  mocks.listContexts.mockReset().mockResolvedValue([{ id: 3, name: 'Дом' }]);
  mocks.listProjects.mockReset().mockResolvedValue({ items: [{ id: 7, name: 'Проект А' }], total: 1 });
});

test('inbox-root — заголовок «Входящие» и счётчик общего числа', async () => {
  renderInbox();
  expect(screen.getByTestId('inbox-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Входящие' })).toBeInTheDocument();
  expect(await screen.findByTestId('inbox-counter')).toHaveTextContent('Всего входящих: 2');
});

test('загрузка — спиннер «Загружаем входящие…», список запрашивается со статусом inbox и страницей по 20', () => {
  mocks.listTasks.mockReset().mockImplementation(() => new Promise(() => {}));
  renderInbox();
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем входящие…');
  expect(mocks.listTasks).toHaveBeenCalledWith({ status: 'inbox', limit: 20, offset: 0 }, expect.anything());
});

test('входящие показываются со ссылками на карточку, контекстом и проектом', async () => {
  const user = userEvent.setup();
  renderInbox();
  await screen.findByText('Первая входящая');
  const title = within(rowOf()).getByTestId('inbox-task-title');
  expect(title).toHaveTextContent('Первая входящая');
  expect(title).toHaveAttribute('href', '/tasks/1');
  expect(rowOf('Первая входящая')).toHaveTextContent('Дом'); // имя контекста
  expect(rowOf('Вторая входящая')).toHaveTextContent('Проект А'); // имя проекта
  await user.click(title); // переход на карточку — последним: он размонтирует список
  expect(await screen.findByText('карточка-задачи')).toBeInTheDocument();
});

test('пустые входящие — «Входящие пусты» со ссылкой на задачи', async () => {
  const user = userEvent.setup();
  mocks.listTasks.mockReset().mockImplementation(listTasksPage({ items: [], total: 0 }));
  renderInbox();
  expect(await screen.findByText('Входящие пусты')).toBeInTheDocument();
  const link = screen.getByTestId('inbox-empty-tasks-link');
  expect(link).toHaveAttribute('href', '/tasks');
  await user.click(link);
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('ошибка загрузки — сообщение и «Повторить», повтор перезапрашивает список', async () => {
  const user = userEvent.setup();
  mocks.listTasks.mockReset().mockRejectedValueOnce(new Error('сеть недоступна')).mockImplementation(listTasksPage());
  renderInbox();
  await screen.findByRole('alert');
  await user.click(screen.getByTestId('feedback-retry'));
  expect(await screen.findByText('Первая входящая')).toBeInTheDocument();
  expect(mocks.listTasks).toHaveBeenCalledTimes(2);
});

describe('действия разбора', () => {
  test('inbox-action-next — «Следующее» отправляет PATCH со статусом next и убирает задачу из списка', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Первая входящая');
    await user.click(within(rowOf()).getByTestId('inbox-action-next'));
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'next' });
    await waitFor(() => expect(screen.queryByText('Первая входящая')).not.toBeInTheDocument());
    expect(screen.getByTestId('inbox-counter')).toHaveTextContent('Всего входящих: 1');
  });

  test('inbox-action-waiting — «Жду» открывает поле и подтверждение; пустое поле даёт ошибку без PATCH', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Первая входящая');
    const row = rowOf();
    await user.click(within(row).getByTestId('inbox-action-waiting'));
    expect(within(row).getByTestId('inbox-waiting-input')).toBeInTheDocument();
    await user.click(within(row).getByTestId('inbox-waiting-submit'));
    expect(within(row).getByTestId('inbox-action-error')).toHaveTextContent('Укажите, кого или чего ждём');
    expect(mocks.patchTask).not.toHaveBeenCalled();

    await user.type(within(row).getByTestId('inbox-waiting-input'), 'Ивана');
    await user.click(within(row).getByTestId('inbox-waiting-submit'));
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'waiting', waitingFor: 'Ивана' });
    await waitFor(() => expect(screen.queryByText('Первая входящая')).not.toBeInTheDocument());
  });

  test('inbox-waiting-cancel — «Отмена» закрывает форму без PATCH', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Первая входящая');
    const row = rowOf();
    await user.click(within(row).getByTestId('inbox-action-waiting'));
    await user.type(within(row).getByTestId('inbox-waiting-input'), 'Ивана');
    await user.click(within(row).getByTestId('inbox-waiting-cancel'));
    expect(within(row).queryByTestId('inbox-waiting-input')).not.toBeInTheDocument();
    expect(mocks.patchTask).not.toHaveBeenCalled();
    expect(screen.getByText('Первая входящая')).toBeInTheDocument();
  });

  test('inbox-action-schedule — «Запланировать»: без даты ошибка, с датой PATCH с ISO-сроком', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Первая входящая');
    const row = rowOf();
    await user.click(within(row).getByTestId('inbox-action-schedule'));
    expect(within(row).getByTestId('inbox-schedule-input')).toBeInTheDocument();
    await user.click(within(row).getByTestId('inbox-schedule-submit'));
    expect(within(row).getByTestId('inbox-action-error')).toHaveTextContent('Укажите срок задачи');
    expect(mocks.patchTask).not.toHaveBeenCalled();

    fireEvent.change(within(row).getByTestId('inbox-schedule-input'), { target: { value: '2100-12-31T10:00' } });
    await user.click(within(row).getByTestId('inbox-schedule-submit'));
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'scheduled', dueDate: new Date(2100, 11, 31, 10, 0).toISOString() });
    await waitFor(() => expect(screen.queryByText('Первая входящая')).not.toBeInTheDocument());
  });

  test('inbox-schedule-cancel — «Отмена» закрывает форму планирования', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Первая входящая');
    const row = rowOf();
    await user.click(within(row).getByTestId('inbox-action-schedule'));
    await user.click(within(row).getByTestId('inbox-schedule-cancel'));
    expect(within(row).queryByTestId('inbox-schedule-input')).not.toBeInTheDocument();
    expect(mocks.patchTask).not.toHaveBeenCalled();
  });

  test('inbox-action-someday — «Когда-нибудь» отправляет PATCH со статусом someday', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Первая входящая');
    await user.click(within(rowOf()).getByTestId('inbox-action-someday'));
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'someday' });
    await waitFor(() => expect(screen.queryByText('Первая входящая')).not.toBeInTheDocument());
  });

  test('inbox-action-done — «Готово» отправляет PATCH со статусом done', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Первая входящая');
    await user.click(within(rowOf()).getByTestId('inbox-action-done'));
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'done' });
    await waitFor(() => expect(screen.queryByText('Первая входящая')).not.toBeInTheDocument());
  });

  test('inbox-action-project — выбор проекта отправляет PATCH с projectId', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Первая входящая');
    const select = within(rowOf()).getByTestId('inbox-action-project');
    expect(select).toHaveValue('');
    await user.selectOptions(select, '7');
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { projectId: 7 });
    await waitFor(() => expect(screen.queryByText('Первая входящая')).not.toBeInTheDocument());
  });

  test('inbox-action-context — выбор контекста отправляет PATCH с contextId', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Первая входящая');
    const select = within(rowOf()).getByTestId('inbox-action-context');
    await user.selectOptions(select, '3');
    expect(mocks.patchTask).toHaveBeenCalledWith(1, { contextId: 3 });
    await waitFor(() => expect(screen.queryByText('Первая входящая')).not.toBeInTheDocument());
  });

  test('ошибка разбора — задача возвращается в список, баннер с сообщением закрывается', async () => {
    const user = userEvent.setup();
    let rejectPatch;
    mocks.patchTask.mockImplementationOnce(() => new Promise((_, reject) => { rejectPatch = reject; }));
    renderInbox();
    await screen.findByText('Первая входящая');
    await user.click(within(rowOf()).getByTestId('inbox-action-next'));
    // Пока запрос висит, задача уже убрана из списка (оптимистичное удаление).
    await waitFor(() => expect(screen.queryByText('Первая входящая')).not.toBeInTheDocument());
    await act(async () => {
      rejectPatch(new Error('сеть недоступна'));
    });
    const banner = await screen.findByTestId('inbox-mutation-error');
    expect(banner).toHaveTextContent('Нет связи с сервером. Проверьте подключение.');
    expect(await screen.findByText('Первая входящая')).toBeInTheDocument(); // откат
    await user.click(screen.getByTestId('inbox-mutation-error-dismiss'));
    expect(screen.queryByTestId('inbox-mutation-error')).not.toBeInTheDocument();
  });
});

describe('удаление во входящих', () => {
  test('inbox-action-delete — подтверждение удаляет, «Отмена» не удаляет', async () => {
    const user = userEvent.setup();
    renderInbox('/inbox', { user: { id: 1, email: 'admin@gtd.local', role: 'admin' } });
    await screen.findByText('Первая входящая');

    await user.click(within(rowOf()).getByTestId('inbox-action-delete'));
    const dialog = await screen.findByTestId('confirm-dialog');
    expect(dialog).toHaveAttribute('role', 'dialog');
    await user.click(screen.getByTestId('confirm-cancel'));
    expect(mocks.deleteTask).not.toHaveBeenCalled();
    expect(screen.getByText('Первая входящая')).toBeInTheDocument();

    await user.click(within(rowOf()).getByTestId('inbox-action-delete'));
    await user.click(await screen.findByTestId('confirm-ok'));
    await waitFor(() => expect(mocks.deleteTask).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.queryByText('Первая входящая')).not.toBeInTheDocument());
    expect(screen.getByTestId('inbox-counter')).toHaveTextContent('Всего входящих: 1');
  });

  test('inbox-action-delete — не показывается пользователю с ролью user', async () => {
    renderInbox('/inbox', { user: { id: 2, email: 'user@gtd.local', role: 'user' } });
    await screen.findByText('Первая входящая');
    expect(screen.queryByTestId('inbox-action-delete')).not.toBeInTheDocument();
  });

  test('ошибка удаления — задача возвращается в список, показан баннер', async () => {
    const user = userEvent.setup();
    mocks.deleteTask.mockRejectedValueOnce(new Error('сеть недоступна'));
    renderInbox('/inbox', { user: { id: 1, email: 'admin@gtd.local', role: 'admin' } });
    await screen.findByText('Первая входящая');
    await user.click(within(rowOf()).getByTestId('inbox-action-delete'));
    await user.click(await screen.findByTestId('confirm-ok'));
    expect(await screen.findByTestId('inbox-mutation-error')).toBeInTheDocument();
    expect(await screen.findByText('Первая входящая')).toBeInTheDocument();
  });
});

describe('пагинация и справочники', () => {
  function twentyOnePage() {
    const firstPage = Array.from({ length: 20 }, (_, index) => ({
      id: index + 1,
      title: `Задача ${index + 1}`,
      notes: '',
      status: 'inbox',
      dueDate: null,
      contextId: null,
      projectId: null,
    }));
    return (params, signal) => {
      if (signal?.aborted) return Promise.reject(new CanceledError());
      return params.offset === 0
        ? Promise.resolve({ items: firstPage, total: 21 })
        : Promise.resolve({ items: [{ id: 21, title: 'Задача 21', notes: '', status: 'inbox', dueDate: null, contextId: null, projectId: null }], total: 21 });
    };
  }

  test('inbox-pager-next/prev — страницы по 20, offset меняется', async () => {
    const user = userEvent.setup();
    mocks.listTasks.mockReset().mockImplementation(twentyOnePage());
    renderInbox();
    await screen.findByText('Задача 1');
    expect(screen.getByTestId('inbox-counter')).toHaveTextContent('Всего входящих: 21');
    expect(screen.getByText('Страница 1 из 2')).toBeInTheDocument();

    await user.click(screen.getByTestId('inbox-pager-next'));
    await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 20 }), expect.anything()));
    expect(await screen.findByText('Задача 21')).toBeInTheDocument();
    expect(screen.getByText('Страница 2 из 2')).toBeInTheDocument();

    await user.click(screen.getByTestId('inbox-pager-prev'));
    await waitFor(() => expect(mocks.listTasks).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0 }), expect.anything()));
    expect(await screen.findByText('Задача 1')).toBeInTheDocument();
  });

  test('после разбора последней задачи на странице — автоматический возврат на предыдущую', async () => {
    const user = userEvent.setup();
    mocks.listTasks.mockReset().mockImplementation(twentyOnePage());
    renderInbox();
    await screen.findByText('Задача 1');
    await user.click(screen.getByTestId('inbox-pager-next'));
    await screen.findByText('Задача 21');
    await user.click(within(rowOf('Задача 21')).getByTestId('inbox-action-done'));
    await waitFor(() => expect(screen.getByText('Задача 1')).toBeInTheDocument());
    expect(screen.getByText('Страница 1 из 2')).toBeInTheDocument();
  });

  test('inbox-refs-retry — ошибка загрузки контекстов и проектов показывается и повторяется', async () => {
    const user = userEvent.setup();
    mocks.listContexts.mockReset().mockRejectedValueOnce(new Error('сеть недоступна')).mockResolvedValue([{ id: 3, name: 'Дом' }]);
    mocks.listProjects.mockReset().mockRejectedValueOnce(new Error('сеть недоступна')).mockResolvedValue({ items: [{ id: 7, name: 'Проект А' }], total: 1 });
    renderInbox();
    expect(await screen.findByTestId('inbox-refs-error')).toHaveTextContent('Не удалось загрузить контексты и проекты.');
    expect(screen.queryByRole('option', { name: 'Дом' })).not.toBeInTheDocument();

    await user.click(screen.getByTestId('inbox-refs-retry'));
    await waitFor(() => expect(screen.getAllByRole('option', { name: 'Дом' }).length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getAllByRole('option', { name: 'Проект А' }).length).toBeGreaterThan(0));
    expect(screen.queryByTestId('inbox-refs-error')).not.toBeInTheDocument();
  });

  test('пустые справочники без ошибки — разбор работает с резервными подписями', async () => {
    mocks.listContexts.mockReset().mockResolvedValue([]);
    mocks.listProjects.mockReset().mockResolvedValue({ items: [], total: 0 });
    renderInbox();
    await screen.findByText('Первая входящая');
    expect(screen.queryByTestId('inbox-refs-error')).not.toBeInTheDocument();
    expect(rowOf()).toHaveTextContent('Контекст #3');
    expect(rowOf('Вторая входящая')).toHaveTextContent('Проект #7');
  });
});
