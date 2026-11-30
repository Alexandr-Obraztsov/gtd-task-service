// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import InboxPage from './InboxPage';

function renderInbox() {
  return renderWithProviders(
    <Routes>
      <Route path="/inbox" element={<InboxPage />} />
    </Routes>,
    { route: '/inbox' },
  );
}

test('каркас страницы входящих: заголовок и корень inbox-root', () => {
  renderInbox();
  expect(screen.getByTestId('inbox-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Входящие' })).toBeInTheDocument();
});
