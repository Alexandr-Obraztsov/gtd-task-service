// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import ContextsPage from './ContextsPage';

// Подменяем слой API: страница покрыта своими тестами, сам модуль — в api/contexts.test.js.
const contextsApi = vi.hoisted(() => ({
  listContexts: vi.fn(),
  listPublicContexts: vi.fn(),
  getContext: vi.fn(),
  createContext: vi.fn(),
  updateContext: vi.fn(),
  deleteContext: vi.fn(),
}));

vi.mock('../api/contexts', () => contextsApi);

const MINE = [
  { id: 1, name: '@дом', isPublic: false },
  { id: 2, name: '@офис', isPublic: true },
];
// Публичный каталог: @офис совпадает по имени с моим контекстом, @кафе — чужой.
const CATALOG = [
  { id: 9, name: '@офис', createdAt: '2026-01-01T10:00:00.000Z' },
  { id: 10, name: '@кафе', createdAt: '2026-01-02T10:00:00.000Z' },
];
// Каталог с ownerId в ответе: @дом — мой (ownerId совпал), @офис — чужой
// с совпавшим именем (пометка «Ваш» по имени здесь была бы ошибкой).
const CATALOG_WITH_OWNER = [
  { id: 9, name: '@дом', ownerId: 1, createdAt: '2026-01-01T10:00:00.000Z' },
  { id: 11, name: '@офис', ownerId: 99, createdAt: '2026-01-03T10:00:00.000Z' },
];

function renderContextsPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/contexts" element={<ContextsPage />} />
      <Route path="/tasks" element={<div>страница-задач</div>} />
    </Routes>,
    { route: '/contexts' },
  );
}

function apiError(status, code, message) {
  return { response: { status, data: { error: { code, message } } } };
}

beforeEach(() => {
  for (const mock of Object.values(contextsApi)) mock.mockReset();
  contextsApi.listContexts.mockResolvedValue(MINE);
  contextsApi.listPublicContexts.mockResolvedValue(CATALOG);
});

// Требование 1: «Мои контексты» — список (имя, отметка «Публичный», ссылка «Открыть задачи»).
test('contexts-root — два раздела, каждый загружает свои данные', async () => {
  renderContextsPage();
  expect(screen.getByTestId('contexts-root')).toBeInTheDocument();
  expect(screen.getByTestId('contexts-create-form')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Контексты' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'Мои контексты' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'Публичный каталог' })).toBeInTheDocument();
  await waitFor(() => expect(contextsApi.listContexts).toHaveBeenCalledWith({}, expect.any(AbortSignal)));
  expect(contextsApi.listPublicContexts).toHaveBeenCalledWith({}, expect.any(AbortSignal));
});

test('contexts-item — имя, отметка «Публичный» только у публичных, «Частный» у остальных', async () => {
  renderContextsPage();
  const items = await screen.findAllByTestId('contexts-item');
  expect(items).toHaveLength(2);
  const names = screen.getAllByTestId('contexts-item-name').map((node) => node.textContent);
  expect(names).toEqual(['@дом', '@офис']);
  expect(screen.getByTestId('contexts-item-public')).toHaveTextContent('Публичный');
  expect(screen.getAllByTestId('contexts-item-public')).toHaveLength(1); // только @офис
  expect(screen.getByText('Частный')).toBeInTheDocument();
});

test('contexts-item-tasks-link — ведёт на «/tasks?contextId=<id>» и работает переходом', async () => {
  const user = userEvent.setup();
  renderContextsPage();
  const links = await screen.findAllByTestId('contexts-item-tasks-link');
  expect(links).toHaveLength(2);
  expect(links[0]).toHaveAttribute('href', '/tasks?contextId=1');
  expect(links[1]).toHaveAttribute('href', '/tasks?contextId=2');
  await user.click(links[1]);
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

// Требование 1: форма добавления (имя, флажок «Публичный», кнопка «Добавить»).
test('contexts-create-submit — создаёт контекст с введённым именем и флажком, очищает форму и перезагружает список', async () => {
  const user = userEvent.setup();
  renderContextsPage();
  await screen.findByTestId('contexts-list');
  const input = screen.getByTestId('contexts-create-input');
  expect(input).toHaveAccessibleName('Имя нового контекста');
  await user.type(input, '@банк');
  await user.click(screen.getByTestId('contexts-create-public'));
  await user.click(screen.getByTestId('contexts-create-submit'));
  await waitFor(() =>
    expect(contextsApi.createContext).toHaveBeenCalledWith({ name: '@банк', isPublic: true }),
  );
  expect(contextsApi.listContexts).toHaveBeenCalledTimes(2); // начальная загрузка + перезагрузка
  expect(contextsApi.listPublicContexts).toHaveBeenCalledTimes(2); // публичный появился и в каталоге
  await waitFor(() => expect(input).toHaveValue(''));
  expect(screen.getByTestId('contexts-create-public')).not.toBeChecked();
});

test('contexts-create-submit — закрытый контекст публичный каталог не трогает', async () => {
  const user = userEvent.setup();
  renderContextsPage();
  await screen.findByTestId('contexts-list');
  await user.type(screen.getByRole('textbox', { name: 'Имя нового контекста' }), '@банк');
  await user.click(screen.getByTestId('contexts-create-submit'));
  await waitFor(() => expect(contextsApi.createContext).toHaveBeenCalledWith({ name: '@банк', isPublic: false }));
  await waitFor(() => expect(contextsApi.listContexts).toHaveBeenCalledTimes(2));
  expect(contextsApi.listPublicContexts).toHaveBeenCalledTimes(1); // каталог не менялся
});

test('contexts-create-submit — пустое имя кнопку блокирует', async () => {
  renderContextsPage();
  await screen.findByTestId('contexts-list');
  expect(screen.getByTestId('contexts-create-submit')).toBeDisabled();
});

// Требование 1: «Переименовать» (поле, «Сохранить», «Отмена»).
test('contexts-item-rename — показывает поле с текущим именем, «Отмена» закрывает без вызова API', async () => {
  const user = userEvent.setup();
  renderContextsPage();
  await screen.findByTestId('contexts-list');
  await user.click(within(screen.getAllByTestId('contexts-item')[0]).getByTestId('contexts-item-rename'));
  const form = screen.getByTestId('contexts-rename-form');
  const input = screen.getByTestId('contexts-rename-input');
  expect(form).toBeInTheDocument();
  expect(input).toHaveValue('@дом');
  expect(screen.getByTestId('contexts-rename-save')).toBeInTheDocument();
  await user.click(screen.getByTestId('contexts-rename-cancel'));
  expect(screen.queryByTestId('contexts-rename-form')).not.toBeInTheDocument();
  expect(contextsApi.updateContext).not.toHaveBeenCalled();
});

test('contexts-rename-save — сохраняет новое имя и перезагружает список', async () => {
  const user = userEvent.setup();
  contextsApi.listContexts
    .mockResolvedValueOnce(MINE)
    .mockResolvedValueOnce([{ id: 1, name: '@дача', isPublic: false }, { id: 2, name: '@офис', isPublic: true }]);
  renderContextsPage();
  await screen.findByTestId('contexts-list');
  await user.click(within(screen.getAllByTestId('contexts-item')[0]).getByTestId('contexts-item-rename'));
  await user.clear(screen.getByTestId('contexts-rename-input'));
  await user.type(screen.getByTestId('contexts-rename-input'), '@дача');
  await user.click(screen.getByTestId('contexts-rename-save'));
  await waitFor(() => expect(contextsApi.updateContext).toHaveBeenCalledWith(1, { name: '@дача' }));
  expect(await screen.findByText('@дача')).toBeInTheDocument();
  expect(screen.queryByTestId('contexts-rename-form')).not.toBeInTheDocument();
  expect(contextsApi.listContexts).toHaveBeenCalledTimes(2);
});

// Требование 1: переключатель «Публичный/Частный».
test('contexts-item-toggle-public — «Сделать публичным» у частного контекста', async () => {
  const user = userEvent.setup();
  renderContextsPage();
  const first = await screen.findAllByTestId('contexts-item');
  const toggle = within(first[0]).getByTestId('contexts-item-toggle-public');
  expect(toggle).toHaveTextContent('Сделать публичным');
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await user.click(toggle);
  await waitFor(() => expect(contextsApi.updateContext).toHaveBeenCalledWith(1, { isPublic: true }));
});

test('contexts-item-toggle-public — «Сделать частным» у публичного контекста', async () => {
  const user = userEvent.setup();
  renderContextsPage();
  const items = await screen.findAllByTestId('contexts-item');
  const toggle = within(items[1]).getByTestId('contexts-item-toggle-public');
  expect(toggle).toHaveTextContent('Сделать частным');
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await user.click(toggle);
  await waitFor(() => expect(contextsApi.updateContext).toHaveBeenCalledWith(2, { isPublic: false }));
});

// Требование 1: «Удалить» через ConfirmDialog с текстом «У задач этот контекст будет очищен».
test('contexts-item-delete — «Отмена» в диалоге закрывает его и ничего не удаляет', async () => {
  const user = userEvent.setup();
  renderContextsPage();
  await screen.findByTestId('contexts-list');
  await user.click(within(screen.getAllByTestId('contexts-item')[0]).getByTestId('contexts-item-delete'));
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('У задач этот контекст будет очищен');
  await user.click(within(dialog).getByTestId('confirm-cancel'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(contextsApi.deleteContext).not.toHaveBeenCalled();
});

test('contexts-item-delete — «Подтвердить» удаляет контекст и перезагружает список', async () => {
  const user = userEvent.setup();
  renderContextsPage();
  await screen.findByTestId('contexts-list');
  await user.click(within(screen.getAllByTestId('contexts-item')[0]).getByTestId('contexts-item-delete'));
  await user.click(within(screen.getByRole('dialog')).getByTestId('confirm-ok'));
  await waitFor(() => expect(contextsApi.deleteContext).toHaveBeenCalledWith(1));
  await waitFor(() => expect(contextsApi.listContexts).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

// Требование 2: «Публичный каталог» — свои отмечены «Ваш», у остальных кнопка «Добавить себе».
test('contexts-public-list — «Ваш» у своего контекста, «Добавить себе» у чужого', async () => {
  renderContextsPage();
  expect(await screen.findByTestId('contexts-public-list')).toBeInTheDocument();
  const items = await screen.findAllByTestId('contexts-public-item');
  expect(items).toHaveLength(2);
  const names = screen.getAllByTestId('contexts-public-item-name').map((node) => node.textContent);
  expect(names).toEqual(['@офис', '@кафе']);
  const mine = within(items[0]);
  expect(mine.getByTestId('contexts-public-mine')).toHaveTextContent('Ваш');
  expect(mine.queryByTestId('contexts-public-add')).not.toBeInTheDocument();
  expect(within(items[1]).getByTestId('contexts-public-add')).toHaveTextContent('Добавить себе');
});

// Пометка «Ваш» в каталоге: по ownerId или по совпадению имени с уже добавленными.
// В CATALOG_WITH_OWNER у @дом ownerId=1 (мой), а @офис с ownerId=99 совпадает по имени с MINE —
// оба помечаются «Ваш», а чужой с новым именем остаётся с кнопкой «Добавить себе».
test('contexts-public-list — «Ваш» по ownerId или совпадению имени, чужой с новым именем — «Добавить себе»', async () => {
  contextsApi.listPublicContexts.mockResolvedValue([
    ...CATALOG_WITH_OWNER,
    { id: 12, name: '@вокзал', ownerId: 99, createdAt: '2026-01-04T10:00:00.000Z' },
  ]);
  renderContextsPage();
  const items = await screen.findAllByTestId('contexts-public-item');
  expect(items).toHaveLength(3);
  const mine = within(items[0]); // @дом, ownerId совпал с текущим пользователем
  expect(mine.getByTestId('contexts-public-mine')).toHaveTextContent('Ваш');
  expect(mine.queryByTestId('contexts-public-add')).not.toBeInTheDocument();
  const sameName = within(items[1]); // @офис, уже есть в моих контекстах по имени
  expect(sameName.getByTestId('contexts-public-mine')).toHaveTextContent('Ваш');
  expect(sameName.queryByTestId('contexts-public-add')).not.toBeInTheDocument();
  const foreign = within(items[2]); // @вокзал, чужой и ещё не добавлен
  expect(foreign.queryByTestId('contexts-public-mine')).not.toBeInTheDocument();
  expect(foreign.getByTestId('contexts-public-add')).toHaveTextContent('Добавить себе');
});

test('contexts-public-add — «Добавить себе» создаёт контекст с тем же именем и показывает заметку', async () => {
  const user = userEvent.setup();
  renderContextsPage();
  const add = await screen.findByTestId('contexts-public-add');
  await user.click(add);
  await waitFor(() => expect(contextsApi.createContext).toHaveBeenCalledWith({ name: '@кафе' }));
  expect(await screen.findByTestId('contexts-add-notice')).toHaveTextContent('Контекст @кафе добавлен вам.');
  expect(contextsApi.listContexts).toHaveBeenCalledTimes(2); // «Ваш» появляется после перезагрузки
  expect(contextsApi.listPublicContexts).toHaveBeenCalledTimes(2);
});

// Замечание 5в ревью: копия из публичного каталога будет частной, даже если
// сам контекст публичный — об этом говорит подсказка кнопки.
test('contexts-public-add — подсказка кнопки предупреждает о частной копии', async () => {
  renderContextsPage();
  const add = await screen.findByTestId('contexts-public-add');
  expect(add).toHaveAttribute('title', 'Добавить себе как частный контекст');
});

test('contexts-public-add — при 409 показывает «Такой контекст у вас уже есть»', async () => {
  const user = userEvent.setup();
  contextsApi.createContext.mockRejectedValueOnce(apiError(409, 'CONFLICT', 'Запись с такими данными уже существует'));
  renderContextsPage();
  await user.click(await screen.findByTestId('contexts-public-add'));
  const alert = await screen.findByTestId('contexts-action-error');
  expect(alert).toHaveAttribute('role', 'alert');
  expect(alert).toHaveTextContent('Такой контекст у вас уже есть');
});

// Баннер ошибки действия: прочие ошибки сервера показываются как есть, «Закрыть» убирает.
test('contexts-action-error — прочая ошибка действия показывается и закрывается', async () => {
  const user = userEvent.setup();
  contextsApi.createContext.mockRejectedValueOnce(apiError(400, 'VALIDATION_ERROR', 'Имя должно начинаться с @'));
  renderContextsPage();
  await screen.findByTestId('contexts-list');
  const input = screen.getByRole('textbox', { name: 'Имя нового контекста' });
  await user.type(input, '@банк');
  await user.click(screen.getByTestId('contexts-create-submit'));
  const alert = await screen.findByTestId('contexts-action-error');
  expect(alert).toHaveTextContent('Имя должно начинаться с @');
  await user.click(within(alert).getByTestId('contexts-action-error-dismiss'));
  expect(screen.queryByTestId('contexts-action-error')).not.toBeInTheDocument();
});

// Требование 3: состояния загрузки, пусто и ошибка — в обоих разделах.
test('состояние загрузки: в обоих разделах спиннеры, пока запросы не ответили', async () => {
  contextsApi.listContexts.mockImplementation(() => new Promise(() => {}));
  contextsApi.listPublicContexts.mockImplementation(() => new Promise(() => {}));
  renderContextsPage();
  const statuses = screen.getAllByRole('status');
  expect(statuses.map((node) => node.textContent)).toEqual(['Загружаем контексты…', 'Загружаем публичный каталог…']);
});

test('состояние пусто: «У вас пока нет контекстов» и «В публичном каталоге пока пусто»', async () => {
  contextsApi.listContexts.mockResolvedValue([]);
  contextsApi.listPublicContexts.mockResolvedValue([]);
  renderContextsPage();
  expect(await screen.findByText('У вас пока нет контекстов')).toBeInTheDocument();
  expect(screen.getByText('Добавьте контекст в форме выше или выберите подходящий в публичном каталоге.')).toBeInTheDocument();
  expect(screen.getByText('В публичном каталоге пока пусто')).toBeInTheDocument();
});

test('состояние ошибки: «Мои контексты» — alert с сообщением и «Повторить» перезагружает', async () => {
  contextsApi.listContexts.mockRejectedValueOnce(apiError(0, 'NETWORK_ERROR', 'Нет связи с сервером. Проверьте подключение.'));
  renderContextsPage();
  const alert = await screen.findByTestId('error-message');
  expect(alert).toHaveAttribute('role', 'alert');
  expect(alert).toHaveTextContent('Нет связи с сервером. Проверьте подключение.');
  await userEvent.setup().click(screen.getByTestId('feedback-retry'));
  await waitFor(() => expect(contextsApi.listContexts).toHaveBeenCalledTimes(2));
});

test('состояние ошибки: «Публичный каталог» — alert с сообщением и «Повторить» перезагружает', async () => {
  contextsApi.listPublicContexts.mockRejectedValueOnce(apiError(500, 'HTTP_ERROR', 'Ошибка сервера (500)'));
  renderContextsPage();
  const alert = await screen.findByTestId('error-message');
  expect(alert).toHaveTextContent('Ошибка сервера (500)');
  await userEvent.setup().click(screen.getByTestId('feedback-retry'));
  await waitFor(() => expect(contextsApi.listPublicContexts).toHaveBeenCalledTimes(2));
});
