// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import ProjectFormPage from './ProjectFormPage';

function renderForm(route) {
  return renderWithProviders(
    <Routes>
      <Route path="/projects/new" element={<ProjectFormPage />} />
      <Route path="/projects/:id/edit" element={<ProjectFormPage />} />
    </Routes>,
    { route },
  );
}

test('каркас формы нового проекта: заголовок «Новый проект» и корень project-form-root', () => {
  renderForm('/projects/new');
  expect(screen.getByTestId('project-form-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Новый проект' })).toBeInTheDocument();
});

test('каркас формы редактирования проекта: заголовок «Редактирование проекта»', () => {
  renderForm('/projects/5/edit');
  expect(screen.getByTestId('project-form-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Редактирование проекта' })).toBeInTheDocument();
});
