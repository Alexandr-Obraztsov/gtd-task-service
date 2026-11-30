// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import ProjectDetailsPage from './ProjectDetailsPage';

function renderDetails() {
  return renderWithProviders(
    <Routes>
      <Route path="/projects/:id" element={<ProjectDetailsPage />} />
    </Routes>,
    { route: '/projects/5' },
  );
}

test('каркас страницы проекта: заголовок и корень project-details-root', () => {
  renderDetails();
  expect(screen.getByTestId('project-details-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Проект' })).toBeInTheDocument();
});
