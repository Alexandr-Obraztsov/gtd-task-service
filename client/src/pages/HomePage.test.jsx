// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import HomePage from './HomePage';

const mocks = vi.hoisted(() => ({
  getWeeklyReview: vi.fn(),
  listNotifications: vi.fn(),
  patchTask: vi.fn(),
}));

vi.mock('../api/review', () => ({ getWeeklyReview: mocks.getWeeklyReview }));
vi.mock('../api/notifications', () => ({ listNotifications: mocks.listNotifications }));
vi.mock('../api/tasks', () => ({ patchTask: mocks.patchTask }));

// Границы «сегодня» строятся от конца текущего дня, поэтому тест не зависит
// от даты запуска. TODAY_SOON — середина между «сейчас» и концом дня: она
// всегда в будущем и не позже конца дня, каким бы ни было время суток запуска
// (конец дня − 60 минут был бы в прошлом после 23:00 локального времени).
const endOfDay = new Date();
endOfDay.setHours(23, 59, 59, 999);
const OVERDUE = new Date(endOfDay.getTime() - 26 * 60 * 60 * 1000).toISOString();
const TODAY_SOON = new Date((Date.now() + endOfDay.getTime()) / 2).toISOString();
const TOMORROW = new Date(endOfDay.getTime() + 2 * 60 * 60 * 1000).toISOString();

const REVIEW = {
  generatedAt: new Date().toISOString(),
  period: { from: OVERDUE, to: new Date().toISOString() },
  counts: { inbox: 3, next: 5, waiting: 2, scheduled: 1, someday: 4, done: 7 },
  completedLastWeek: 2,
  overdue: [{ id: 1, title: 'Просроченная задача', status: 'next', dueDate: OVERDUE }],
  dueSoon: [
    { id: 2, title: 'Задача на сегодня', status: 'scheduled', dueDate: TODAY_SOON },
    { id: 3, title: 'Задача на завтра', status: 'next', dueDate: TOMORROW },
  ],
  projectsWithoutNext: [{ id: 9, name: 'Проект без next', active: 2 }],
  staleWaiting: [],
  someday: [],
};

const UNREAD_PAGE = {
  items: [
    {
      id: 21,
      taskId: 1,
      type: 'reminder',
      title: 'Просроченная задача',
      message: 'Напоминание: Просроченная задача',
      createdAt: '2026-05-01T08:00:00.000Z',
      readAt: null,
    },
    {
      id: 22,
      taskId: null,
      type: 'due',
      title: 'Без задачи',
      message: 'Наступил срок: Без задачи',
      createdAt: '2026-05-01T07:00:00.000Z',
      readAt: null,
    },
  ],
  total: 2,
  unreadCount: 2,
  limit: 5,
  offset: 0,
};

function renderHome(route = '/') {
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/tasks" element={<div>страница-задач</div>} />
      <Route path="/notifications" element={<div>страница-уведомлений</div>} />
      <Route path="/login" element={<div>страница-входа</div>} />
      <Route path="/register" element={<div>страница-регистрации</div>} />
    </Routes>,
    { route },
  );
}

beforeEach(() => {
  mocks.getWeeklyReview.mockReset().mockResolvedValue(REVIEW);
  mocks.listNotifications.mockReset().mockResolvedValue(UNREAD_PAGE);
  mocks.patchTask.mockReset().mockResolvedValue({ id: 1, title: 'Просроченная задача', status: 'done' });
});

test('панель «Сегодня» с заголовком и ссылкой «Все задачи» на /tasks', async () => {
  renderHome();
  expect(screen.getByRole('heading', { level: 1, name: 'Сегодня' })).toBeInTheDocument();
  expect(screen.getByTestId('home-tasks-link')).toHaveAttribute('href', '/tasks');
  expect(await screen.findByTestId('home-today-root')).toBeInTheDocument();
});

test('home-tasks-link ведёт на страницу задач по клику', async () => {
  const user = userEvent.setup();
  renderHome();
  await user.click(screen.getByTestId('home-tasks-link'));
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('последние 5 непрочитанных уведомлений запрашиваются с unreadOnly и limit 5', async () => {
  renderHome();
  const items = await screen.findAllByTestId('home-notification-item');
  expect(screen.getByTestId('home-notifications-root')).toBeInTheDocument();
  expect(mocks.listNotifications).toHaveBeenCalledWith({ unreadOnly: true, limit: 5, offset: 0 }, expect.anything());
  expect(items).toHaveLength(2);
});

test('уведомление с taskId — ссылка на задачу, без taskId — текст; типы подписаны', async () => {
  renderHome();
  await screen.findAllByTestId('home-notification-item');
  const titles = screen.getAllByTestId('home-notification-title');
  expect(titles[0].tagName.toLowerCase()).toBe('a');
  expect(titles[0]).toHaveAttribute('href', '/tasks/1');
  expect(titles[1].tagName.toLowerCase()).toBe('span');
  expect(titles[1]).toHaveTextContent('Без задачи');
  const types = screen.getAllByTestId('home-notification-type').map((node) => node.textContent);
  expect(types).toEqual(['Напоминание', 'Срок']);
  expect(screen.getByText('Наступил срок: Без задачи')).toBeInTheDocument();
});

test('«Все уведомления» ведёт на /notifications', async () => {
  const user = userEvent.setup();
  renderHome();
  await user.click(await screen.findByTestId('home-notifications-all-link'));
  expect(await screen.findByText('страница-уведомлений')).toBeInTheDocument();
});

test('задачи на сегодня: просроченные и до конца дня, завтрашние не попадают, просроченные отмечены', async () => {
  renderHome();
  const items = await screen.findAllByTestId('home-today-task-item');
  expect(items).toHaveLength(2); // «Задача на завтра» отфильтрована
  const titles = screen.getAllByTestId('home-today-task-title').map((node) => node.textContent);
  expect(titles).toEqual(['Просроченная задача', 'Задача на сегодня']); // сортировка по сроку
  expect(screen.getAllByTestId('home-today-task-title')[0]).toHaveAttribute('href', '/tasks/1');
  expect(screen.getByTestId('home-today-task-overdue')).toHaveTextContent('Просрочено');
  expect(items[0]).toHaveClass('is-overdue');
  expect(items[1]).not.toHaveClass('is-overdue');
});

test('«готово» работает: отметка задачи отправляет статус done и убирает её из списка', async () => {
  const user = userEvent.setup();
  renderHome();
  await screen.findAllByTestId('home-today-task-item');
  await user.click(screen.getAllByTestId('home-today-task-toggle')[0]);
  expect(mocks.patchTask).toHaveBeenCalledWith(1, { status: 'done' });
  await waitFor(() => {
    expect(screen.getAllByTestId('home-today-task-item')).toHaveLength(1);
  });
});

test('после «готово» счётчики GTD обновляются: done +1, прежний статус −1', async () => {
  const user = userEvent.setup();
  renderHome();
  await screen.findAllByTestId('home-today-task-item');
  // Первая задача панели — «Просроченная задача» со статусом next.
  await user.click(screen.getAllByTestId('home-today-task-toggle')[0]);
  expect(await within(screen.getByTestId('home-count-done')).findByText('8')).toBeInTheDocument();
  expect(within(screen.getByTestId('home-count-next')).getByText('4')).toBeInTheDocument();
  // Остальные счётчики не меняются.
  expect(within(screen.getByTestId('home-count-inbox')).getByText('3')).toBeInTheDocument();
});

test('при ошибке отметки «готово» счётчики GTD не меняются', async () => {
  mocks.patchTask.mockRejectedValueOnce({ response: { status: 500 } });
  const user = userEvent.setup();
  renderHome();
  await screen.findAllByTestId('home-today-task-item');
  await user.click(screen.getAllByTestId('home-today-task-toggle')[0]);
  expect(await screen.findByTestId('home-today-task-error')).toHaveTextContent('Ошибка сервера (500)');
  expect(within(screen.getByTestId('home-count-done')).getByText('7')).toBeInTheDocument();
  expect(within(screen.getByTestId('home-count-next')).getByText('5')).toBeInTheDocument();
});

test('ошибка отметки «готово» показывается сообщением', async () => {
  mocks.patchTask.mockRejectedValueOnce({ response: { status: 500 } });
  const user = userEvent.setup();
  renderHome();
  await screen.findAllByTestId('home-today-task-item');
  await user.click(screen.getAllByTestId('home-today-task-toggle')[0]);
  expect(await screen.findByTestId('home-today-task-error')).toHaveTextContent('Ошибка сервера (500)');
});

test('счётчики списков GTD — ссылки-пресеты с числами', async () => {
  renderHome();
  expect((await screen.findByTestId('home-counts-root'))).toBeInTheDocument();
  const cases = [
    ['home-count-inbox', '/tasks?status=inbox', 'Входящие', '3'],
    ['home-count-next', '/tasks?status=next', 'Следующие', '5'],
    ['home-count-waiting', '/tasks?status=waiting', 'Жду', '2'],
    ['home-count-scheduled', '/tasks?status=scheduled', 'Запланировано', '1'],
    ['home-count-someday', '/tasks?status=someday', 'Когда-нибудь', '4'],
    ['home-count-done', '/tasks?status=done', 'Готово', '7'],
  ];
  for (const [testid, href, label, count] of cases) {
    const link = await screen.findByTestId(testid);
    expect(link).toHaveAttribute('href', href);
    expect(link).toHaveTextContent(count);
    expect(link).toHaveTextContent(label);
  }
});

test('проекты без следующего действия показываются со ссылкой и числом активных задач', async () => {
  renderHome();
  expect(await screen.findByTestId('home-projects-root')).toBeInTheDocument();
  const link = await screen.findByTestId('home-project-without-next-link');
  expect(link).toHaveAttribute('href', '/projects/9');
  expect(link).toHaveTextContent('Проект без next');
  expect(screen.getByTestId('home-project-without-next')).toHaveTextContent('активных задач: 2');
});

test('пустые разделы показывают пустые состояния', async () => {
  mocks.getWeeklyReview.mockResolvedValue({
    ...REVIEW,
    overdue: [],
    dueSoon: [],
    projectsWithoutNext: [],
  });
  mocks.listNotifications.mockResolvedValue({ items: [], total: 0, unreadCount: 0, limit: 5, offset: 0 });
  renderHome();
  expect(await screen.findByText('Непрочитанных уведомлений нет')).toBeInTheDocument();
  expect(await screen.findByText('На сегодня задач нет')).toBeInTheDocument();
  expect(await screen.findByText('Таких проектов нет')).toBeInTheDocument();
});

test('загрузка — спиннеры обоих разделов', async () => {
  mocks.getWeeklyReview.mockReturnValue(new Promise(() => {}));
  mocks.listNotifications.mockReturnValue(new Promise(() => {}));
  renderHome();
  expect(screen.getByText('Загружаем уведомления…')).toBeInTheDocument();
  expect(screen.getByText('Загружаем задачи на сегодня…')).toBeInTheDocument();
});

test('ошибка обзора — alert с кнопкой «Повторить», повтор вызывает обзор заново', async () => {
  mocks.getWeeklyReview.mockRejectedValueOnce(new Error('сеть недоступна'));
  const user = userEvent.setup();
  renderHome();
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером. Проверьте подключение.');
  await user.click(screen.getByTestId('feedback-retry'));
  expect(mocks.getWeeklyReview).toHaveBeenCalledTimes(2);
});

test('ошибка уведомлений — alert с кнопкой «Повторить», повтор вызывает список заново', async () => {
  mocks.listNotifications.mockRejectedValueOnce(new Error('сеть недоступна'));
  const user = userEvent.setup();
  renderHome();
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером. Проверьте подключение.');
  await user.click(screen.getByTestId('feedback-retry'));
  expect(mocks.listNotifications).toHaveBeenCalledTimes(2);
});

test('анониму показывается промо-блок, панель «Сегодня» скрыта', async () => {
  renderWithProviders(
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<div>страница-входа</div>} />
      <Route path="/register" element={<div>страница-регистрации</div>} />
    </Routes>,
    { status: 'anonymous' },
  );
  expect(screen.getByRole('heading', { level: 1, name: 'GTD Tasks' })).toBeInTheDocument();
  expect(screen.queryByTestId('home-tasks-link')).not.toBeInTheDocument();
  expect(screen.queryByTestId('home-today-root')).not.toBeInTheDocument();
  expect(mocks.getWeeklyReview).not.toHaveBeenCalled();
  expect(mocks.listNotifications).not.toHaveBeenCalled();
  const user = userEvent.setup();
  await user.click(screen.getByTestId('home-login'));
  expect(await screen.findByText('страница-входа')).toBeInTheDocument();
});

test('home-register — анониму ведёт на «/register»', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/register" element={<div>страница-регистрации</div>} />
    </Routes>,
    { status: 'anonymous' },
  );
  await user.click(screen.getByTestId('home-register'));
  expect(await screen.findByText('страница-регистрации')).toBeInTheDocument();
});
