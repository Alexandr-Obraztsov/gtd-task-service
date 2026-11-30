// Важно: подмена AuthContext регистрируется здесь, поэтому этот импорт — первый.
import { renderWithProviders } from '../test/render';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import NotificationCenter from './NotificationCenter';

// Подмена источника данных колокольчика; хук браузерных уведомлений — реальный,
// но через подменённый window.Notification (jsdom его не реализует).
const mocks = vi.hoisted(() => ({ useNotifications: vi.fn() }));

vi.mock('../hooks/useNotifications', () => ({ useNotifications: mocks.useNotifications }));

class FakeNotification {
  constructor(title, options) {
    FakeNotification.created.push({ title, options });
  }
}
FakeNotification.created = [];
FakeNotification.permission = 'default';
FakeNotification.requestPermission = vi.fn(() => Promise.resolve('granted'));

function renderCenter() {
  return renderWithProviders(
    <Routes>
      <Route path="*" element={<NotificationCenter />} />
      <Route path="/notifications" element={<div>страница-уведомлений</div>} />
    </Routes>,
    { route: '/tasks' },
  );
}

beforeEach(() => {
  FakeNotification.created = [];
  FakeNotification.permission = 'default';
  FakeNotification.requestPermission.mockClear();
  window.Notification = FakeNotification;
});

afterEach(() => {
  delete window.Notification;
});

test('notification-center-link — ссылка на /notifications', () => {
  mocks.useNotifications.mockReturnValue({ unreadCount: 0 });
  renderCenter();
  expect(screen.getByTestId('notification-center-link')).toHaveAttribute('href', '/notifications');
});

test('счётчик notification-center-count показывает число непрочитанных', () => {
  mocks.useNotifications.mockReturnValue({ unreadCount: 7 });
  renderCenter();
  expect(screen.getByTestId('notification-center-count')).toHaveTextContent('7');
});

test('при нуле непрочитанных счётчик не показывается', () => {
  mocks.useNotifications.mockReturnValue({ unreadCount: 0 });
  renderCenter();
  expect(screen.queryByTestId('notification-center-count')).not.toBeInTheDocument();
});

test('клик по колокольчику открывает страницу уведомлений', async () => {
  const user = userEvent.setup();
  mocks.useNotifications.mockReturnValue({ unreadCount: 2 });
  renderCenter();
  await user.click(screen.getByTestId('notification-center-link'));
  expect(await screen.findByText('страница-уведомлений')).toBeInTheDocument();
});

test('при росте непрочитанных и разрешении granted показывается уведомление браузера', () => {
  FakeNotification.permission = 'granted';
  mocks.useNotifications.mockReturnValue({ unreadCount: 2 });
  const { rerender } = render(
    <MemoryRouter initialEntries={['/tasks']}>
      <NotificationCenter />
    </MemoryRouter>,
  );
  expect(FakeNotification.created).toHaveLength(0); // первая установка не считается ростом
  mocks.useNotifications.mockReturnValue({ unreadCount: 5 });
  rerender(
    <MemoryRouter initialEntries={['/tasks']}>
      <NotificationCenter />
    </MemoryRouter>,
  );
  expect(FakeNotification.created).toHaveLength(1);
  expect(FakeNotification.created[0].options.body).toContain('5');
});

test('notification-desktop-status — состояние «по умолчанию» с кнопкой включения', async () => {
  const user = userEvent.setup();
  mocks.useNotifications.mockReturnValue({ unreadCount: 1 });
  renderCenter();
  expect(screen.getByTestId('notification-desktop-status')).toHaveTextContent('по умолчанию');
  await user.click(screen.getByTestId('notification-desktop-enable'));
  expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
});

test('после разрешения кнопка исчезает, состояние меняется на «разрешено»', async () => {
  const user = userEvent.setup();
  mocks.useNotifications.mockReturnValue({ unreadCount: 1 });
  renderCenter();
  await user.click(screen.getByTestId('notification-desktop-enable'));
  expect(await screen.findByTestId('notification-desktop-status')).toHaveTextContent('разрешено');
  expect(screen.queryByTestId('notification-desktop-enable')).not.toBeInTheDocument();
});

test('при запрещённом разрешении состояние «запрещено» и кнопки включения нет', () => {
  FakeNotification.permission = 'denied';
  mocks.useNotifications.mockReturnValue({ unreadCount: 1 });
  renderCenter();
  expect(screen.getByTestId('notification-desktop-status')).toHaveTextContent('запрещено');
  expect(screen.queryByTestId('notification-desktop-enable')).not.toBeInTheDocument();
});

test('в браузере без Notification API блок уведомлений не показывается', () => {
  delete window.Notification;
  mocks.useNotifications.mockReturnValue({ unreadCount: 1 });
  renderCenter();
  expect(screen.queryByTestId('notification-desktop-status')).not.toBeInTheDocument();
  expect(screen.queryByTestId('notification-desktop-enable')).not.toBeInTheDocument();
});
