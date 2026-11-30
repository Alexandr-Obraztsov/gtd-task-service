// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import NotFoundPage from './NotFoundPage';

function renderNotFound() {
  return renderWithProviders(
    <Routes>
      <Route path="*" element={<NotFoundPage />} />
      <Route path="/" element={<div>страница-главная</div>} />
    </Routes>,
    { status: 'anonymous', route: '/несуществующий-путь' },
  );
}

test('неизвестный путь показывает «Страница не найдена»', () => {
  renderNotFound();
  expect(screen.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeInTheDocument();
});

test('not-found-home — ссылка «На главную» ведёт на «/»', async () => {
  const user = userEvent.setup();
  renderNotFound();
  const link = screen.getByTestId('not-found-home');
  expect(link).toHaveAttribute('href', '/');
  await user.click(link);
  expect(await screen.findByText('страница-главная')).toBeInTheDocument();
});
