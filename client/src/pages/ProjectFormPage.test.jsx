// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import ProjectFormPage from './ProjectFormPage';

const mocks = vi.hoisted(() => ({
  listProjects: vi.fn(),
  createProject: vi.fn(),
  getProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
}));

vi.mock('../api/projects', () => ({
  listProjects: mocks.listProjects,
  createProject: mocks.createProject,
  getProject: mocks.getProject,
  updateProject: mocks.updateProject,
  deleteProject: mocks.deleteProject,
}));

const SAVED = { id: 2, name: 'Переезд', description: '', status: 'active' };

function renderForm(route = '/projects/new') {
  return renderWithProviders(
    <Routes>
      <Route path="/projects/new" element={<ProjectFormPage />} />
      <Route path="/projects/:id/edit" element={<ProjectFormPage />} />
      <Route path="/projects/:id" element={<div>страница-проекта</div>} />
      <Route path="/projects" element={<div>страница-проектов</div>} />
    </Routes>,
    { route },
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

// Отказ в формате ответа сервера: normalizeError пробрасывает error.message.
function serverError(message) {
  return { response: { status: 500, data: { error: { code: 'HTTP_ERROR', message } } } };
}

test('форма нового проекта: заголовок «Новый проект», пустые поля, статус active', () => {
  renderForm();
  expect(screen.getByTestId('project-form-root')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Новый проект' })).toBeInTheDocument();
  expect(screen.getByTestId('project-form-name')).toHaveValue('');
  expect(screen.getByTestId('project-form-description')).toHaveValue('');
  expect(screen.getByTestId('project-form-status')).toHaveValue('active');
  expect(screen.getByTestId('project-form-submit')).toHaveTextContent('Создать');
  expect(screen.getByTestId('project-form-cancel')).toHaveAttribute('href', '/projects');
});

test('project-form-loading — при загрузке проекта для редактирования показывается индикатор', async () => {
  let resolveGet;
  mocks.getProject.mockReturnValue(new Promise((resolve) => { resolveGet = resolve; }));
  renderForm('/projects/5/edit');
  expect(screen.getByTestId('project-form-loading')).toBeInTheDocument();
  resolveGet({ id: 5, name: 'Переезд', description: 'Кухня', status: 'someday' });
  await waitFor(() => expect(screen.getByTestId('project-form-name')).toHaveValue('Переезд'));
  expect(screen.queryByTestId('project-form-loading')).not.toBeInTheDocument();
});

test('форма редактирования заполнена данными проекта', async () => {
  mocks.getProject.mockResolvedValue({ id: 5, name: 'Переезд', description: 'Кухня', status: 'someday' });
  renderForm('/projects/5/edit');
  // Ждём данные формы (h1 одинаковый в состояниях загрузки и формы).
  await waitFor(() => expect(screen.getByTestId('project-form-name')).toHaveValue('Переезд'));
  expect(screen.getByRole('heading', { level: 1, name: 'Редактирование проекта' })).toBeInTheDocument();
  expect(screen.getByTestId('project-form-description')).toHaveValue('Кухня');
  expect(screen.getByTestId('project-form-status')).toHaveValue('someday');
  expect(screen.getByTestId('project-form-submit')).toHaveTextContent('Сохранить');
  expect(screen.getByTestId('project-form-cancel')).toHaveAttribute('href', '/projects/5');
});

test('создание: createProject с введёнными полями, переход на страницу проекта', async () => {
  const user = userEvent.setup();
  mocks.createProject.mockResolvedValue(SAVED);
  renderForm();
  await user.type(screen.getByTestId('project-form-name'), 'Переезд');
  await user.type(screen.getByTestId('project-form-description'), 'Кухня');
  await user.selectOptions(screen.getByTestId('project-form-status'), 'done');
  await user.click(screen.getByTestId('project-form-submit'));
  await waitFor(() => expect(mocks.createProject).toHaveBeenCalledWith({ name: 'Переезд', description: 'Кухня', status: 'done' }));
  expect(await screen.findByText('страница-проекта')).toBeInTheDocument();
});

test('валидация имени: пустое название — «Название обязательно.», createProject не вызван', async () => {
  const user = userEvent.setup();
  renderForm();
  await user.click(screen.getByTestId('project-form-submit'));
  expect(screen.getByText('Название обязательно.')).toBeInTheDocument();
  expect(mocks.createProject).not.toHaveBeenCalled();
});

test('валидация имени: 101 символ — сообщение о максимальной длине', async () => {
  const user = userEvent.setup();
  renderForm();
  await user.type(screen.getByTestId('project-form-name'), 'п'.repeat(101));
  await user.click(screen.getByTestId('project-form-submit'));
  expect(screen.getByText('Название — не более 100 символов.')).toBeInTheDocument();
  expect(mocks.createProject).not.toHaveBeenCalled();
});

test('валидация имени снимается при вводе, корректное название проходит', async () => {
  const user = userEvent.setup();
  mocks.createProject.mockResolvedValue(SAVED);
  renderForm();
  await user.click(screen.getByTestId('project-form-submit'));
  expect(screen.getByText('Название обязательно.')).toBeInTheDocument();
  await user.type(screen.getByTestId('project-form-name'), 'Ремонт');
  expect(screen.queryByText('Название обязательно.')).not.toBeInTheDocument();
  await user.click(screen.getByTestId('project-form-submit'));
  await waitFor(() => expect(mocks.createProject).toHaveBeenCalled());
});

test('редактирование: updateProject с новыми полями, переход на страницу проекта', async () => {
  const user = userEvent.setup();
  mocks.getProject.mockResolvedValue({ id: 5, name: 'Переезд', description: 'Кухня', status: 'active' });
  mocks.updateProject.mockResolvedValue({ id: 5, name: 'Переезд 2', description: 'Кухня', status: 'active' });
  renderForm('/projects/5/edit');
  await screen.findByTestId('project-form-name');
  await user.clear(screen.getByTestId('project-form-name'));
  await user.type(screen.getByTestId('project-form-name'), 'Переезд 2');
  await user.click(screen.getByTestId('project-form-submit'));
  await waitFor(() => expect(mocks.updateProject).toHaveBeenCalledWith('5', { name: 'Переезд 2', description: 'Кухня', status: 'active' }));
  expect(await screen.findByText('страница-проекта')).toBeInTheDocument();
});

test('ошибка загрузки при редактировании — error-message с «Повторить»', async () => {
  const user = userEvent.setup();
  mocks.getProject.mockRejectedValueOnce(serverError('Сеть недоступна'));
  mocks.getProject.mockResolvedValue({ id: 5, name: 'Переезд', description: '', status: 'active' });
  renderForm('/projects/5/edit');
  expect(await screen.findByTestId('error-message')).toHaveTextContent('Сеть недоступна');
  await user.click(screen.getByTestId('feedback-retry'));
  await waitFor(() => expect(screen.getByTestId('project-form-name')).toHaveValue('Переезд'));
});

test('ошибка сервера: общий error-message и поле name с сообщением от сервера', async () => {
  const user = userEvent.setup();
  mocks.createProject.mockRejectedValue({
    response: {
      status: 400,
      data: { error: { code: 'VALIDATION_ERROR', message: 'Ошибка валидации', details: [{ field: 'name', message: 'Название не может быть длиннее 100 символов' }] } },
    },
  });
  renderForm();
  await user.type(screen.getByTestId('project-form-name'), 'Название');
  await user.click(screen.getByTestId('project-form-submit'));
  expect(await screen.findByTestId('error-message')).toHaveTextContent('Ошибка валидации');
  expect(screen.getByText('Название не может быть длиннее 100 символов')).toBeInTheDocument();
  expect(screen.getByTestId('project-form-submit')).toBeEnabled();
});
