// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TaskItem } from './TaskItem';

const TASK = { id: 5, title: 'Написать отчёт', notes: '', status: 'inbox', dueDate: '2026-06-01T10:00:00.000Z', contextId: null };

function renderItem(task = TASK, { canDelete = true, onToggle = vi.fn(), onRemove = vi.fn() } = {}) {
  return { onToggle, onRemove, ...renderWithProviders(<ul><TaskItem task={task} contextName={null} canDelete={canDelete} onToggle={onToggle} onRemove={onRemove} /></ul>) };
}

test('task-item-toggle — чекбокс переключает задачу: onToggle получает id', async () => {
  const user = userEvent.setup();
  const { onToggle } = renderItem();
  await user.click(screen.getByTestId('task-item-toggle'));
  expect(onToggle).toHaveBeenCalledTimes(1);
  expect(onToggle).toHaveBeenCalledWith(5);
});

test('task-item-toggle — отмечен для задачи со статусом done', () => {
  renderItem({ ...TASK, status: 'done' });
  expect(screen.getByTestId('task-item-toggle')).toBeChecked();
});

test('task-item-toggle — недоступен, пока задача сохраняется', () => {
  renderItem({ ...TASK, pending: true });
  expect(screen.getByTestId('task-item-toggle')).toBeDisabled();
});

test('task-item-toggle — во время сохранения aria-busy="true"', () => {
  renderItem({ ...TASK, pending: true });
  expect(screen.getByTestId('task-item-toggle')).toHaveAttribute('aria-busy', 'true');
});

test('task-item-toggle — без сохранения атрибута aria-busy нет', () => {
  renderItem(TASK);
  expect(screen.getByTestId('task-item-toggle')).not.toHaveAttribute('aria-busy');
});

test('task-item-saving — во время сохранения «сохраняется…» в живом регионе aria-live="polite"', () => {
  renderItem({ ...TASK, pending: true });
  const region = screen.getByTestId('task-item-saving');
  expect(region).toHaveAttribute('aria-live', 'polite');
  expect(region).toHaveTextContent('сохраняется…');
});

test('task-item-saving — регион смонтирован и пуст вне сохранения', () => {
  renderItem(TASK);
  const region = screen.getByTestId('task-item-saving');
  expect(region).toHaveAttribute('aria-live', 'polite');
  expect(region).toHaveTextContent('');
});

test('task-item-title — ссылка на «/tasks/:id» с названием задачи', async () => {
  const user = userEvent.setup();
  renderItem();
  const link = screen.getByTestId('task-item-title');
  expect(link).toHaveAttribute('href', '/tasks/5');
  expect(link).toHaveTextContent('Написать отчёт');
  await user.click(link);
});

test('task-item-title — у сохраняющейся задачи вместо ссылки текст', () => {
  renderItem({ ...TASK, pending: true });
  expect(screen.queryByTestId('task-item-title')).not.toBeInTheDocument();
  expect(screen.getByText('Написать отчёт')).toBeInTheDocument();
  expect(screen.getByText('сохраняется…')).toBeInTheDocument();
});

test('task-item-delete — удаляет после подтверждения: onRemove получает id', async () => {
  const user = userEvent.setup();
  const { onRemove } = renderItem();
  await user.click(screen.getByTestId('task-item-delete'));
  expect(onRemove).not.toHaveBeenCalled(); // без подтверждения не удаляем
  await user.click(await screen.findByTestId('confirm-ok'));
  expect(onRemove).toHaveBeenCalledTimes(1);
  expect(onRemove).toHaveBeenCalledWith(5);
});

test('task-item-delete — «Отмена» и Escape закрывают диалог без удаления', async () => {
  const user = userEvent.setup();
  const { onRemove } = renderItem();
  await user.click(screen.getByTestId('task-item-delete'));
  expect(await screen.findByTestId('confirm-dialog')).toBeInTheDocument();
  await user.click(screen.getByTestId('confirm-cancel'));
  expect(onRemove).not.toHaveBeenCalled();
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();

  await user.click(screen.getByTestId('task-item-delete'));
  await screen.findByTestId('confirm-dialog');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(onRemove).not.toHaveBeenCalled();
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();
});

test('task-item-delete — недоступен, пока задача сохраняется', () => {
  renderItem({ ...TASK, pending: true });
  expect(screen.getByTestId('task-item-delete')).toBeDisabled();
});

test('task-item-delete — не показывается без права удаления (не admin)', () => {
  renderItem(TASK, { canDelete: false });
  expect(screen.queryByTestId('task-item-delete')).not.toBeInTheDocument();
});

test('строка показывает статус словами и срок', () => {
  renderItem();
  expect(screen.getByText('Входящие')).toBeInTheDocument();
  expect(screen.getByText(/срок:/)).toBeInTheDocument();
});
