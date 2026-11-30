// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import NotificationsPage from './NotificationsPage';

function renderNotifications() {
  return renderWithProviders(
    <Routes>
      <Route path="/notifications" element={<NotificationsPage />} />
    </Routes>,
    { route: '/notifications' },
  );
}

test('каркас страницы уведомлений: заголовок и корень notifications-root', () => {
  renderNotifications();
  expect(screen.getByTestId('notifications-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Уведомления' })).toBeInTheDocument();
});
