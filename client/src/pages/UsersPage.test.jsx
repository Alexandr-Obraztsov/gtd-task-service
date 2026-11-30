// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CanceledError } from 'axios';
import { Route, Routes } from 'react-router-dom';
import { formatDate } from '../utils/format';
import UsersPage from './UsersPage';

const mocks = vi.hoisted(() => ({
  listUsers: vi.fn(),
  getUser: vi.fn(),
  changeRole: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock('../api/users', () => ({ listUsers: mocks.listUsers, getUser: mocks.getUser, changeRole: mocks.changeRole, deleteUser: mocks.deleteUser }));

// Ответ GET /users по контракту сервера: { items, total, limit, offset }.
const USERS_PAGE = {
  items: [
    { id: 1, email: 'admin@gtd.local', role: 'admin', createdAt: '2026-01-01T09:00:00.000Z' },
    { id: 2, email: 'mod@gtd.local', role: 'moderator', createdAt: '2026-01-02T09:00:00.000Z' },
  ],
  total: 2,
  limit: 20,
  offset: 0,
};

const PAGE_AFTER_DELETE = {
  items: [{ id: 1, email: 'admin@gtd.local', role: 'admin', createdAt: '2026-01-01T09:00:00.000Z' }],
  total: 1,
  limit: 20,
  offset: 0,
};

const ADMIN = { id: 1, email: 'admin@gtd.local', role: 'admin' };
const MODERATOR = { id: 2, email: 'mod@gtd.local', role: 'moderator' };

function renderUsers({ user } = { user: ADMIN }) {
  return renderWithProviders(
    <Routes>
      <Route path="/users" element={<UsersPage />} />
      <Route path="/tasks" element={<div>страница-задач</div>} />
    </Routes>,
    { route: '/users', user },
  );
}

// Реальный axios при отмене бросает CanceledError; подмена повторяет это поведение.
function listUsersPage(page = USERS_PAGE) {
  return (params, signal) => {
    if (signal?.aborted) return Promise.reject(new CanceledError());
    return Promise.resolve(page);
  };
}

beforeEach(() => {
  mocks.listUsers.mockReset().mockImplementation(listUsersPage());
  mocks.getUser.mockReset();
  mocks.changeRole.mockReset().mockResolvedValue({ ...MODERATOR, role: 'admin' });
  mocks.deleteUser.mockReset().mockResolvedValue();
});

test('роль user — ForbiddenPage: «Недостаточно прав» и ссылка «К задачам», список не запрашивается', async () => {
  const user = userEvent.setup();
  renderUsers({ user: { id: 5, email: 'plain@gtd.local', role: 'user' } });
  expect(screen.getByTestId('forbidden-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Недостаточно прав' })).toBeInTheDocument();
  const link = screen.getByTestId('forbidden-tasks-link');
  expect(link).toHaveAttribute('href', '/tasks');
  expect(link).toHaveTextContent('К задачам');
  await user.click(link);
  expect(screen.getByText('страница-задач')).toBeInTheDocument();
  expect(mocks.listUsers).not.toHaveBeenCalled();
});

test('moderator — только просмотр: e-mail, роль, дата регистрации; действий нет', async () => {
  renderUsers({ user: MODERATOR });
  const list = await screen.findByTestId('users-list');
  expect(list).toBeInTheDocument();
  expect(screen.getByText('admin@gtd.local')).toBeInTheDocument();
  expect(screen.getByText('mod@gtd.local')).toBeInTheDocument();
  expect(screen.getByText('Пользователь')).toBeInTheDocument();
  expect(screen.getByText(formatDate('2026-01-02T09:00:00.000Z'))).toBeInTheDocument();
  expect(screen.queryByTestId('users-role-select-2')).not.toBeInTheDocument();
  expect(screen.queryByTestId('users-delete-2')).not.toBeInTheDocument();
  expect(screen.queryByTestId('users-pager-next')).not.toBeInTheDocument();
});

test('admin — в чужой строке есть выбор роли и «Удалить»', async () => {
  renderUsers();
  const select = await screen.findByTestId('users-role-select-2');
  expect(select).toBeEnabled();
  expect(select).toHaveValue('moderator');
  // Пока роль не изменена, подтверждать нечего — кнопка недоступна.
  expect(screen.getByTestId('users-role-submit-2')).toBeDisabled();
  expect(screen.getByTestId('users-delete-2')).toBeEnabled();
  const user = userEvent.setup();
  await user.selectOptions(select, 'admin');
  expect(screen.getByTestId('users-role-submit-2')).toBeEnabled();
});

test('admin — в собственной строке оба действия недоступны', async () => {
  renderUsers();
  await screen.findByTestId('users-list');
  expect(screen.getByTestId('users-role-select-1')).toBeDisabled();
  expect(screen.getByTestId('users-role-submit-1')).toBeDisabled();
  expect(screen.getByTestId('users-delete-1')).toBeDisabled();
  expect(screen.getByText('Собственную учётную запись изменить нельзя')).toBeInTheDocument();
});

test('users-role-filter — выбор роли перезапрашивает список с role и сбрасывает страницу', async () => {
  const user = userEvent.setup();
  renderUsers();
  await screen.findByTestId('users-list');
  await user.selectOptions(screen.getByTestId('users-role-filter'), 'user');
  await waitFor(() =>
    expect(mocks.listUsers).toHaveBeenLastCalledWith({ role: 'user', limit: 20, offset: 0 }, expect.anything()),
  );
});

test('users-pager-next — пагинация по 20: следующая страница запрашивается с offset 20', async () => {
  const user = userEvent.setup();
  mocks.listUsers.mockImplementation(listUsersPage({ ...USERS_PAGE, total: 41 }));
  renderUsers();
  await screen.findByTestId('users-list');
  expect(screen.getByTestId('users-pager-prev')).toBeDisabled();
  await user.click(screen.getByTestId('users-pager-next'));
  await waitFor(() =>
    expect(mocks.listUsers).toHaveBeenLastCalledWith({ role: '', limit: 20, offset: 20 }, expect.anything()),
  );
  expect(screen.getByTestId('users-pager-prev')).toBeEnabled();
  expect(screen.getByText('Страница 2 из 3')).toBeInTheDocument();
});

test('admin — смена роли: changeRole вызывается с новой ролью, показывается сообщение об успехе', async () => {
  const user = userEvent.setup();
  renderUsers();
  const select = await screen.findByTestId('users-role-select-2');
  await user.selectOptions(select, 'admin');
  await user.click(screen.getByTestId('users-role-submit-2'));
  await waitFor(() => expect(mocks.changeRole).toHaveBeenCalledWith(2, 'admin'));
  const success = await screen.findByTestId('users-success');
  expect(success).toHaveTextContent('Роль пользователя mod@gtd.local изменена на «Администратор»');
  await waitFor(() => expect(mocks.listUsers).toHaveBeenCalledTimes(2)); // список перезагружен
});

test('admin — ошибка сервера при смене роли: баннер с сообщением, выбор откатывается', async () => {
  const user = userEvent.setup();
  mocks.changeRole.mockRejectedValueOnce({
    response: { status: 409, data: { error: { code: 'CONFLICT', message: 'Нельзя изменить собственную роль' } } },
  });
  renderUsers();
  const select = await screen.findByTestId('users-role-select-2');
  await user.selectOptions(select, 'admin');
  await user.click(screen.getByTestId('users-role-submit-2'));
  const alert = await screen.findByTestId('users-error');
  expect(alert).toHaveTextContent('Нельзя изменить собственную роль');
  expect(screen.getByTestId('users-role-select-2')).toHaveValue('moderator');
  expect(screen.queryByTestId('users-success')).not.toBeInTheDocument();
});

test('admin — «Удалить» спрашивает подтверждение, подтверждение удаляет и показывает успех', async () => {
  const user = userEvent.setup();
  mocks.listUsers.mockReset().mockImplementation((params, signal) => {
    if (signal?.aborted) return Promise.reject(new CanceledError());
    const calls = mocks.listUsers.mock.calls.length;
    return Promise.resolve(calls === 1 ? USERS_PAGE : PAGE_AFTER_DELETE);
  });
  renderUsers();
  await screen.findByTestId('users-row-2');
  await user.click(screen.getByTestId('users-delete-2'));
  const dialog = screen.getByTestId('confirm-dialog');
  expect(dialog).toHaveTextContent('Удалить пользователя?');
  expect(dialog).toHaveTextContent('mod@gtd.local');
  await user.click(screen.getByTestId('confirm-ok'));
  await waitFor(() => expect(mocks.deleteUser).toHaveBeenCalledWith(2));
  expect(await screen.findByTestId('users-success')).toHaveTextContent('Пользователь mod@gtd.local удалён');
  await screen.findByTestId('users-list');
  expect(screen.queryByTestId('users-row-2')).not.toBeInTheDocument();
});

test('admin — отмена подтверждения не удаляет пользователя', async () => {
  const user = userEvent.setup();
  renderUsers();
  await screen.findByTestId('users-row-2');
  await user.click(screen.getByTestId('users-delete-2'));
  await user.click(screen.getByTestId('confirm-cancel'));
  expect(mocks.deleteUser).not.toHaveBeenCalled();
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();
  expect(screen.getByTestId('users-row-2')).toBeInTheDocument();
});

test('admin — ошибка сервера при удалении: баннер с сообщением, строка остаётся', async () => {
  const user = userEvent.setup();
  mocks.deleteUser.mockRejectedValueOnce({
    response: { status: 403, data: { error: { code: 'FORBIDDEN', message: 'Недостаточно прав' } } },
  });
  renderUsers();
  await screen.findByTestId('users-row-2');
  await user.click(screen.getByTestId('users-delete-2'));
  await user.click(screen.getByTestId('confirm-ok'));
  const alert = await screen.findByTestId('users-error');
  expect(alert).toHaveTextContent('Недостаточно прав');
  expect(screen.getByTestId('users-row-2')).toBeInTheDocument();
  expect(screen.queryByTestId('users-success')).not.toBeInTheDocument();
});

test('users-error-dismiss — баннер ошибки закрывается', async () => {
  const user = userEvent.setup();
  mocks.deleteUser.mockRejectedValueOnce({
    response: { status: 403, data: { error: { code: 'FORBIDDEN', message: 'Недостаточно прав' } } },
  });
  renderUsers();
  await screen.findByTestId('users-row-2');
  await user.click(screen.getByTestId('users-delete-2'));
  await user.click(screen.getByTestId('confirm-ok'));
  await screen.findByTestId('users-error');
  await user.click(screen.getByTestId('users-error-dismiss'));
  expect(screen.queryByTestId('users-error')).not.toBeInTheDocument();
});

test('загрузка — состояние «Загружаем пользователей…»', () => {
  mocks.listUsers.mockImplementation(() => new Promise(() => {}));
  renderUsers();
  expect(screen.getByText('Загружаем пользователей…')).toBeInTheDocument();
});

test('ошибка загрузки — баннер с сообщением и «Повторить» перезагружает список', async () => {
  mocks.listUsers.mockRejectedValueOnce({
    response: { status: 500, data: { error: { code: 'HTTP_ERROR', message: 'Ошибка сервера (500)' } } },
  });
  renderUsers();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Ошибка сервера (500)');
  await userEvent.setup().click(screen.getByTestId('feedback-retry'));
  expect(await screen.findByTestId('users-list')).toBeInTheDocument();
  expect(mocks.listUsers).toHaveBeenCalledTimes(2);
});

test('пустой список без фильтра — «Пользователей нет»', async () => {
  mocks.listUsers.mockImplementation(listUsersPage({ items: [], total: 0, limit: 20, offset: 0 }));
  renderUsers();
  expect(await screen.findByText('Пользователей нет')).toBeInTheDocument();
});

test('users-role-filter — пустой отфильтрованный список — «Никого не найдено»', async () => {
  const user = userEvent.setup();
  // Первый запрос возвращает пользователей, повторный после выбора роли — пустую страницу.
  mocks.listUsers.mockReset().mockImplementation((params, signal) => {
    if (signal?.aborted) return Promise.reject(new CanceledError());
    const calls = mocks.listUsers.mock.calls.length;
    return Promise.resolve(calls === 1 ? USERS_PAGE : { items: [], total: 0, limit: 20, offset: 0 });
  });
  renderUsers();
  await screen.findByTestId('users-list');
  await user.selectOptions(screen.getByTestId('users-role-filter'), 'user');
  expect(await screen.findByText('Никого не найдено')).toBeInTheDocument();
  expect(screen.queryByText('Пользователей нет')).not.toBeInTheDocument();
  expect(mocks.listUsers).toHaveBeenLastCalledWith({ role: 'user', limit: 20, offset: 0 }, expect.anything());
});

test('после удаления последнего пользователя страницы — возврат на предыдущую', async () => {
  const user = userEvent.setup();
  // Всего 21 пользователь: страница 1 — 20 записей (id 1–20), страница 2 — одна (id 21).
  let serverTotal = 21;
  const FULL_PAGE = Array.from({ length: 20 }, (_, index) => ({
    id: index + 1,
    email: `user${index + 1}@gtd.local`,
    role: 'user',
    createdAt: '2026-01-03T09:00:00.000Z',
  }));
  mocks.listUsers.mockReset().mockImplementation((params, signal) => {
    if (signal?.aborted) return Promise.reject(new CanceledError());
    const { offset = 0 } = params ?? {};
    if (offset >= 20) {
      // После удаления страница 2 опустела (total 20 => offset 20 за концом списка).
      return Promise.resolve(
        serverTotal === 21
          ? { items: [{ id: 21, email: 'last@gtd.local', role: 'user', createdAt: '2026-02-01T09:00:00.000Z' }], total: 21, limit: 20, offset: 20 }
          : { items: [], total: 20, limit: 20, offset: 20 },
      );
    }
    return Promise.resolve({ items: FULL_PAGE, total: serverTotal, limit: 20, offset: 0 });
  });
  mocks.deleteUser.mockReset().mockImplementation(async () => {
    serverTotal = 20; // удаление единственного пользователя страницы 2
  });
  renderUsers();
  await screen.findByTestId('users-row-1');
  await user.click(screen.getByTestId('users-pager-next')); // переходим на страницу 2
  await screen.findByTestId('users-row-21');
  expect(screen.getByText('Страница 2 из 2')).toBeInTheDocument();
  await user.click(screen.getByTestId('users-delete-21'));
  await user.click(screen.getByTestId('confirm-ok'));
  // Автовозврат: перезапрос второй страницы (пустой), затем первой с offset 0.
  await waitFor(() => expect(screen.queryByTestId('users-row-21')).not.toBeInTheDocument());
  expect(await screen.findByTestId('users-row-1')).toBeInTheDocument();
  expect(mocks.listUsers).toHaveBeenLastCalledWith({ role: '', limit: 20, offset: 0 }, expect.anything());
  expect(mocks.listUsers.mock.calls.some(([params]) => params?.offset === 20)).toBe(true);
  expect(screen.queryByTestId('users-pager-next')).not.toBeInTheDocument(); // total 20 <= 20 — пагинации нет
  expect(screen.getByTestId('users-success')).toHaveTextContent('Пользователь last@gtd.local удалён');
});

test('отменённый запрос не показывает ошибку', async () => {
  mocks.listUsers.mockRejectedValueOnce(new CanceledError());
  renderUsers();
  await waitFor(() => expect(mocks.listUsers).toHaveBeenCalled());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
