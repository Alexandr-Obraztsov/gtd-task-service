// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import WeeklyReviewPage from './WeeklyReviewPage';

function renderReview() {
  return renderWithProviders(
    <Routes>
      <Route path="/review" element={<WeeklyReviewPage />} />
    </Routes>,
    { route: '/review' },
  );
}

test('каркас страницы обзора недели: заголовок и корень weekly-review-root', () => {
  renderReview();
  expect(screen.getByTestId('weekly-review-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Обзор недели' })).toBeInTheDocument();
});
