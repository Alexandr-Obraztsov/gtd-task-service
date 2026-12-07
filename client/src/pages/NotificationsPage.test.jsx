// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import NotificationsPage from './NotificationsPage';
import { formatDate } from '../utils/format';

const mocks = vi.hoisted(() => ({
  listNotifications: vi.fn(),
  markAllRead: vi.fn(),
  markRead: vi.fn(),
  deleteNotification: vi.fn(),
}));

vi.mock('../api/notifications', () => ({
  listNotifications: mocks.listNotifications,
  markAllRead: mocks.markAllRead,
  markRead: mocks.markRead,
  deleteNotification: mocks.deleteNotification,
}));

// Форма настроек покрыта своим тестом; здесь важен только факт раздела «Настройки».
vi.mock('../components/PreferencesForm', () => ({ default: () => null }));

const UNREAD = {
  id: 11,
  taskId: 42,
  type: 'reminder',
  title: 'Оплатить счёт',
  message: 'Напоминание: Оплатить счёт',
  fireFor: '2026-05-01T09:00:00.000Z',
  createdAt: '2026-05-01T08:00:00.000Z',
  readAt: null,
};

const READ = {
  ...UNREAD,
  id: 12,
  taskId: null,
  type: 'due',
  title: 'Сдать отчёт',
  message: 'Наступил срок: Сдать отчёт',
  readAt: '2026-05-01T10:00:00.000Z',
};

function page(items, unreadCount = items.filter((item) => !item.readAt).length, total = items.length) {
  return { items, total, unreadCount, limit: 20, offset: 0 };
}

function renderNotifications() {
  return renderWithProviders(
    <Routes>
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/tasks/:id" element={<div>страница-задачи</div>} />
    </Routes>,
    { route: '/notifications' },
  );
}

beforeEach(() => {
  mocks.listNotifications.mockReset().mockResolvedValue(page([UNREAD, READ]));
  mocks.markAllRead.mockReset().mockResolvedValue(undefined);
  mocks.markRead.mockReset().mockResolvedValue({ ...UNREAD, readAt: '2026-06-01T10:00:00.000Z' });
  mocks.deleteNotification.mockReset().mockResolvedValue(undefined);
});

test('каркас: заголовок, счётчики и раздел настроек на странице', async () => {
  renderNotifications();
  expect(screen.getByTestId('notifications-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Уведомления' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'Настройки' })).toBeInTheDocument();
  expect(await screen.findByTestId('notifications-total')).toHaveTextContent('Всего: 2 · непрочитанных: 1');
});

test('элемент показывает тип, название, текст, дату и отметку «не прочитано»', async () => {
  renderNotifications();
  const items = await screen.findAllByTestId('notifications-item');
  expect(items).toHaveLength(2);
  const types = screen.getAllByTestId('notifications-item-type').map((node) => node.textContent);
  expect(types).toEqual(['Напоминание', 'Срок']);
  expect(screen.getAllByTestId('notifications-item-title').map((node) => node.textContent)).toEqual([
    'Оплатить счёт',
    'Сдать отчёт',
  ]);
  expect(screen.getAllByTestId('notifications-item-message').map((node) => node.textContent)).toEqual([
    'Напоминание: Оплатить счёт',
    'Наступил срок: Сдать отчёт',
  ]);
  const dates = screen.getAllByTestId('notifications-item-date').map((node) => node.textContent);
  expect(dates).toEqual([formatDate(UNREAD.createdAt), formatDate(READ.createdAt)]);
  expect(screen.getByTestId('notifications-item-unread')).toHaveTextContent('не прочитано');
  // Прочитанное уведомление отметки не имеет.
  const readItem = screen.getByText('Сдать отчёт').closest('li');
  expect(readItem.querySelector('[data-testid="notifications-item-unread"]')).toBeNull();
});

test('«Открыть задачу» — ссылка только у уведомления с taskId и ведёт на /tasks/:id', async () => {
  const user = userEvent.setup();
  renderNotifications();
  const link = await screen.findByTestId('notifications-item-open');
  expect(link).toHaveAttribute('href', '/tasks/42');
  await user.click(link);
  expect(await screen.findByText('страница-задачи')).toBeInTheDocument();
});

test('переключатель «Все»/«Непрочитанные» меняет unreadOnly и сбрасывает страницу', async () => {
  const user = userEvent.setup();
  renderNotifications();
  await screen.findAllByTestId('notifications-item');
  expect(mocks.listNotifications).toHaveBeenLastCalledWith({ unreadOnly: false, limit: 20, offset: 0 }, expect.anything());
  await user.click(screen.getByTestId('notifications-filter-unread'));
  expect(mocks.listNotifications).toHaveBeenLastCalledWith({ unreadOnly: true, limit: 20, offset: 0 }, expect.anything());
  await user.click(screen.getByTestId('notifications-filter-all'));
  expect(mocks.listNotifications).toHaveBeenLastCalledWith({ unreadOnly: false, limit: 20, offset: 0 }, expect.anything());
});

test('«Обновить» перезагружает список', async () => {
  const user = userEvent.setup();
  renderNotifications();
  await screen.findAllByTestId('notifications-item');
  expect(mocks.listNotifications).toHaveBeenCalledTimes(1);
  await user.click(screen.getByTestId('notifications-refresh'));
  expect(mocks.listNotifications).toHaveBeenCalledTimes(2);
});

test('«Прочитать все» вызывает markAllRead и перезагружает список', async () => {
  const user = userEvent.setup();
  renderNotifications();
  await screen.findAllByTestId('notifications-item');
  await user.click(screen.getByTestId('notifications-read-all'));
  expect(mocks.markAllRead).toHaveBeenCalledTimes(1);
  expect(mocks.listNotifications).toHaveBeenCalledTimes(2);
});

test('«Прочитать все» заблокировано, когда непрочитанных нет', async () => {
  mocks.listNotifications.mockResolvedValue(page([READ], 0));
  renderNotifications();
  await screen.findByTestId('notifications-item');
  expect(screen.getByTestId('notifications-read-all')).toBeDisabled();
});

test('«Прочитано» отмечает уведомление прочитанным: отметка исчезает, счётчик уменьшается', async () => {
  const user = userEvent.setup();
  renderNotifications();
  await user.click(await screen.findByTestId('notifications-item-read'));
  expect(mocks.markRead).toHaveBeenCalledWith(11);
  await waitFor(() => {
    expect(screen.queryByTestId('notifications-item-read')).not.toBeInTheDocument();
  });
  expect(screen.queryByTestId('notifications-item-unread')).not.toBeInTheDocument();
  expect(screen.getByTestId('notifications-total')).toHaveTextContent('непрочитанных: 0');
});

test('в фильтре «Непрочитанные» «Прочитано» убирает уведомление из списка', async () => {
  const user = userEvent.setup();
  renderNotifications();
  await screen.findAllByTestId('notifications-item'); // начальный ответ «Все» из beforeEach
  mocks.listNotifications.mockResolvedValueOnce(page([UNREAD])); // ответ фильтра «Непрочитанные»
  await user.click(screen.getByTestId('notifications-filter-unread'));
  expect(await screen.findByTestId('notifications-item-unread')).toHaveTextContent('не прочитано');
  await user.click(screen.getByTestId('notifications-item-read'));
  expect(mocks.markRead).toHaveBeenCalledWith(11);
  await waitFor(() => {
    expect(screen.queryByTestId('notifications-item')).not.toBeInTheDocument();
  });
  expect(screen.getByText('Непрочитанных уведомлений нет')).toBeInTheDocument();
  expect(screen.getByTestId('notifications-total')).toHaveTextContent('Всего: 0 · непрочитанных: 0');
});

test('ошибка «Прочитано» показывается как action-error и закрывается кнопкой', async () => {
  mocks.markRead.mockRejectedValueOnce({ response: { status: 500 } });
  const user = userEvent.setup();
  renderNotifications();
  await user.click(await screen.findByTestId('notifications-item-read'));
  expect(await screen.findByTestId('notifications-action-error')).toHaveTextContent('Ошибка сервера (500)');
  await user.click(screen.getByTestId('notifications-action-error-dismiss'));
  expect(screen.queryByTestId('notifications-action-error')).not.toBeInTheDocument();
});

test('«Удалить» открывает ConfirmDialog; «Отмена» закрывает без запроса', async () => {
  const user = userEvent.setup();
  renderNotifications();
  await screen.findAllByTestId('notifications-item');
  await user.click(screen.getAllByTestId('notifications-item-delete')[0]);
  expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
  expect(screen.getByTestId('confirm-dialog')).toHaveTextContent('Оплатить счёт');
  await user.click(screen.getByTestId('confirm-cancel'));
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();
  expect(mocks.deleteNotification).not.toHaveBeenCalled();
});

test('подтверждение удаления вызывает deleteNotification и убирает элемент', async () => {
  const user = userEvent.setup();
  renderNotifications();
  await screen.findAllByTestId('notifications-item');
  await user.click(screen.getAllByTestId('notifications-item-delete')[0]);
  await user.click(screen.getByTestId('confirm-ok'));
  expect(mocks.deleteNotification).toHaveBeenCalledWith(11);
  await waitFor(() => {
    expect(screen.queryByText('Оплатить счёт')).not.toBeInTheDocument();
  });
  expect(screen.getByTestId('notifications-total')).toHaveTextContent('Всего: 1 · непрочитанных: 0');
});

test('«Ещё» догружает следующую порцию 20 к уже показанным', async () => {
  const firstPage = Array.from({ length: 20 }, (_, index) => ({
    ...READ,
    id: index + 1,
    taskId: index + 1,
    title: `Задача ${index + 1}`,
    message: `Напоминание: Задача ${index + 1}`,
  }));
  const secondPage = [{ ...READ, id: 21, taskId: 21, title: 'Задача 21', message: 'Напоминание: Задача 21' }];
  mocks.listNotifications
    .mockReset()
    .mockResolvedValueOnce(page(firstPage, 1, 21))
    .mockResolvedValueOnce(page(secondPage, 1, 21));
  const user = userEvent.setup();
  renderNotifications();
  expect((await screen.findAllByTestId('notifications-item')).length).toBeGreaterThanOrEqual(20);
  expect(screen.queryByText('Задача 21')).not.toBeInTheDocument();
  await user.click(screen.getByTestId('notifications-more'));
  expect(mocks.listNotifications).toHaveBeenLastCalledWith({ unreadOnly: false, limit: 20, offset: 20 }, expect.anything());
  expect(await screen.findByText('Задача 21')).toBeInTheDocument();
  expect(screen.queryByTestId('notifications-more')).not.toBeInTheDocument();
});

test('ошибка загрузки — сообщение с кнопкой «Повторить», повтор вызывает список заново', async () => {
  mocks.listNotifications.mockRejectedValueOnce(new Error('сеть недоступна'));
  const user = userEvent.setup();
  renderNotifications();
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером. Проверьте подключение.');
  await user.click(screen.getByTestId('feedback-retry'));
  expect(await screen.findAllByTestId('notifications-item')).toHaveLength(2);
});

test('пустой список показывает соответствующее состояние для фильтра', async () => {
  mocks.listNotifications.mockResolvedValue(page([], 0));
  renderNotifications();
  expect(await screen.findByText('Уведомлений нет')).toBeInTheDocument();
  const user = userEvent.setup();
  await user.click(screen.getByTestId('notifications-filter-unread'));
  expect(await screen.findByText('Непрочитанных уведомлений нет')).toBeInTheDocument();
});
