// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import UsersPage from './UsersPage';

function renderUsers() {
  return renderWithProviders(
    <Routes>
      <Route path="/users" element={<UsersPage />} />
    </Routes>,
    { route: '/users', user: { id: 2, email: 'mod@gtd.local', role: 'moderator' } },
  );
}

test('каркас страницы пользователей: заголовок и корень users-root', () => {
  renderUsers();
  expect(screen.getByTestId('users-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Пользователи' })).toBeInTheDocument();
});
