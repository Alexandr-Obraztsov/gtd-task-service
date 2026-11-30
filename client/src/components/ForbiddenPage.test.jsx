// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import ForbiddenPage from './ForbiddenPage';

function renderForbidden() {
  return renderWithProviders(
    <Routes>
      <Route path="/tasks" element={<div>страница-задач</div>} />
      <Route path="*" element={<ForbiddenPage />} />
    </Routes>,
    { route: '/users' },
  );
}

test('forbidden-root — заголовок «Недостаточно прав» и пояснение', () => {
  renderForbidden();
  expect(screen.getByTestId('forbidden-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Недостаточно прав' })).toBeInTheDocument();
  expect(screen.getByText('Этот раздел доступен только модераторам и администраторам.')).toBeInTheDocument();
});

test('forbidden-tasks-link — ссылка «К задачам» ведёт на /tasks', async () => {
  const user = userEvent.setup();
  renderForbidden();
  const link = screen.getByTestId('forbidden-tasks-link');
  expect(link).toHaveAttribute('href', '/tasks');
  expect(link).toHaveTextContent('К задачам');
  await user.click(link);
  expect(screen.getByText('страница-задач')).toBeInTheDocument();
});
