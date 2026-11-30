// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import ProjectsPage from './ProjectsPage';

function renderProjects() {
  return renderWithProviders(
    <Routes>
      <Route path="/projects" element={<ProjectsPage />} />
    </Routes>,
    { route: '/projects' },
  );
}

test('каркас страницы проектов: заголовок и корень projects-root', () => {
  renderProjects();
  expect(screen.getByTestId('projects-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Проекты' })).toBeInTheDocument();
});
