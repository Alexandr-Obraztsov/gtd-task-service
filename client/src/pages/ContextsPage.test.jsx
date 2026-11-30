// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import ContextsPage from './ContextsPage';

function renderContexts() {
  return renderWithProviders(
    <Routes>
      <Route path="/contexts" element={<ContextsPage />} />
    </Routes>,
    { route: '/contexts' },
  );
}

test('каркас страницы контекстов: заголовок и корень contexts-root', () => {
  renderContexts();
  expect(screen.getByTestId('contexts-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Контексты' })).toBeInTheDocument();
});
