import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TaskFilters } from './TaskFilters';

const CONTEXTS = [
  { id: 3, name: 'Дом' },
  { id: 4, name: 'Офис' },
];
const PROJECTS = [
  { id: 7, name: 'Переезд' },
  { id: 8, name: 'Ремонт' },
];

function renderFilters(props = {}) {
  const handlers = {
    onSearch: vi.fn(),
    onStatus: vi.fn(),
    onContext: vi.fn(),
    onProject: vi.fn(),
    ...props,
  };
  renderWithProviders(
    <TaskFilters search="переезд" status="next" contextId="3" projectId="7" contexts={CONTEXTS} projects={PROJECTS} {...handlers}>
      <span className="total">Всего: 5</span>
    </TaskFilters>,
  );
  return handlers;
}

test('task-filters — панель с поиском, статусом, контекстом и проектом', () => {
  renderFilters();
  expect(screen.getByTestId('task-filters')).toBeInTheDocument();
  expect(screen.getByTestId('tasks-search-input')).toHaveValue('переезд');
  expect(screen.getByTestId('tasks-status-filter')).toHaveValue('next');
  expect(screen.getByTestId('tasks-context-filter')).toHaveValue('3');
  expect(screen.getByTestId('tasks-project-filter')).toHaveValue('7');
  expect(screen.getByText('Всего: 5')).toBeInTheDocument(); // children внутри той же строки
});

test('tasks-search-input — ввод передаётся в onSearch', async () => {
  const user = userEvent.setup();
  const handlers = renderFilters();
  await user.type(screen.getByTestId('tasks-search-input'), 'а');
  expect(handlers.onSearch).toHaveBeenLastCalledWith('переезда');
});

test('tasks-status-filter — содержит все статусы GTD', () => {
  renderFilters();
  expect(screen.getByRole('option', { name: 'Все статусы' }).value).toBe('');
  expect(screen.getByRole('option', { name: 'Следующие' }).value).toBe('next');
  expect(screen.getByRole('option', { name: 'Ожидание' }).value).toBe('waiting');
  expect(screen.getByRole('option', { name: 'Запланировано' }).value).toBe('scheduled');
  expect(screen.getByRole('option', { name: 'Когда-нибудь' }).value).toBe('someday');
  expect(screen.getByRole('option', { name: 'Готово' }).value).toBe('done');
  expect(screen.getByRole('option', { name: 'Входящие' }).value).toBe('inbox');
});

test('tasks-context-filter — список контекстов и выбор передаётся в onContext', async () => {
  const user = userEvent.setup();
  const handlers = renderFilters();
  expect(screen.getByRole('option', { name: 'Все контексты' }).value).toBe('');
  expect(screen.getByRole('option', { name: 'Дом' }).value).toBe('3');
  expect(screen.getByRole('option', { name: 'Офис' }).value).toBe('4');
  await user.selectOptions(screen.getByTestId('tasks-context-filter'), '4');
  expect(handlers.onContext).toHaveBeenCalledWith('4');
});

test('tasks-project-filter — список проектов и выбор передаётся в onProject', async () => {
  const user = userEvent.setup();
  const handlers = renderFilters();
  expect(screen.getByRole('option', { name: 'Все проекты' }).value).toBe('');
  expect(screen.getByRole('option', { name: 'Переезд' }).value).toBe('7');
  expect(screen.getByRole('option', { name: 'Ремонт' }).value).toBe('8');
  await user.selectOptions(screen.getByTestId('tasks-project-filter'), '8');
  expect(handlers.onProject).toHaveBeenCalledWith('8');
});

test('tasks-status-filter — выбор статуса передаётся в onStatus', async () => {
  const user = userEvent.setup();
  const handlers = renderFilters();
  await user.selectOptions(screen.getByTestId('tasks-status-filter'), 'someday');
  expect(handlers.onStatus).toHaveBeenCalledWith('someday');
});

test('tasks-search-input — ввод ограничен 100 символами', () => {
  renderFilters();
  expect(screen.getByTestId('tasks-search-input')).toHaveAttribute('maxLength', '100');
});
