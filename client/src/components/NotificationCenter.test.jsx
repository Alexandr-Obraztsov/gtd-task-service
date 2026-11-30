// Важно: подмена AuthContext регистрируется здесь, поэтому этот импорт — первый.
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import NotificationCenter from './NotificationCenter';
import { vi } from 'vitest';

const mocks = vi.hoisted(() => ({ useNotifications: vi.fn() }));

vi.mock('../hooks/useNotifications', () => ({ useNotifications: mocks.useNotifications }));

function renderCenter() {
  return renderWithProviders(
    <Routes>
      <Route path="*" element={<NotificationCenter />} />
      <Route path="/notifications" element={<div>страница-уведомлений</div>} />
    </Routes>,
    { route: '/tasks' },
  );
}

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
