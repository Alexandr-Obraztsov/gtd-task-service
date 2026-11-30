// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import ProjectCard from './ProjectCard';

const STATS = { total: 3, done: 1, active: 2, nextActionId: 7, nextActionTitle: 'Заказать машину' };

const PROJECT = {
  id: 5,
  name: 'Переезд',
  description: 'Кухня, коридор, документы',
  status: 'active',
  stats: STATS,
};

function renderCard(props = {}) {
  const onToggleStatus = props.onToggleStatus ?? vi.fn();
  const onDelete = props.onDelete ?? vi.fn();
  renderWithProviders(<ProjectCard project={PROJECT} onToggleStatus={onToggleStatus} onDelete={onDelete} {...props} />);
  return { onToggleStatus, onDelete };
}

test('project-card-name — ссылка на страницу проекта с именем', () => {
  renderCard();
  const name = screen.getByTestId('project-card-name');
  expect(name).toHaveTextContent('Переезд');
  expect(name).toHaveAttribute('href', '/projects/5');
});

test('project-card-status — подпись статуса active', () => {
  renderCard({ project: { ...PROJECT, status: 'active' } });
  expect(screen.getByTestId('project-card-status')).toHaveTextContent('Активен');
});

test.each([
  ['someday', 'Когда-нибудь'],
  ['done', 'Завершён'],
])('project-card-status — подпись статуса %s', (status, label) => {
  renderCard({ project: { ...PROJECT, status } });
  expect(screen.getByTestId('project-card-status')).toHaveTextContent(label);
});

test('project-card-progress — прогресс «done/total»', () => {
  renderCard();
  expect(screen.getByTestId('project-card-progress')).toHaveTextContent('Выполнено: 1 из 3');
});

test('project-card-progress — без задач прогресс «0 из 0»', () => {
  renderCard({ project: { ...PROJECT, stats: { ...STATS, total: 0, done: 0 } } });
  expect(screen.getByTestId('project-card-progress')).toHaveTextContent('Выполнено: 0 из 0');
});

test('project-card-next-action — ссылка на следующее действие', () => {
  renderCard();
  const next = screen.getByTestId('project-card-next-action');
  expect(next).toHaveTextContent('Следующее: Заказать машину');
  expect(next).toHaveAttribute('href', '/tasks/7');
});

test('без следующего действия показывается project-card-no-next, ссылки нет', () => {
  renderCard({ project: { ...PROJECT, stats: { ...STATS, nextActionId: null, nextActionTitle: null } } });
  expect(screen.getByTestId('project-card-no-next')).toBeInTheDocument();
  expect(screen.queryByTestId('project-card-next-action')).not.toBeInTheDocument();
});

test('project-card-open и project-card-edit — ссылки «Открыть» и «Редактировать»', () => {
  renderCard();
  expect(screen.getByTestId('project-card-open')).toHaveAttribute('href', '/projects/5');
  expect(screen.getByTestId('project-card-edit')).toHaveAttribute('href', '/projects/5/edit');
});

test('project-card-toggle-status — «Завершить» у активного проекта вызывает onToggleStatus', async () => {
  const user = userEvent.setup();
  const { onToggleStatus } = renderCard();
  const button = screen.getByTestId('project-card-toggle-status');
  expect(button).toHaveTextContent('Завершить');
  await user.click(button);
  expect(onToggleStatus).toHaveBeenCalledWith(PROJECT);
});

test('project-card-toggle-status — «Возобновить» у завершённого проекта', async () => {
  const user = userEvent.setup();
  const { onToggleStatus } = renderCard({ project: { ...PROJECT, status: 'done' } });
  expect(screen.getByTestId('project-card-toggle-status')).toHaveTextContent('Возобновить');
  await user.click(screen.getByTestId('project-card-toggle-status'));
  expect(onToggleStatus).toHaveBeenCalledWith({ ...PROJECT, status: 'done' });
});

test('project-card-delete — кнопка вызывает onDelete, сама не удаляет', async () => {
  const user = userEvent.setup();
  const { onDelete } = renderCard();
  await user.click(screen.getByTestId('project-card-delete'));
  expect(onDelete).toHaveBeenCalledWith(PROJECT);
});

test('pending — кнопки действий отключены', () => {
  renderCard({ pending: true });
  expect(screen.getByTestId('project-card-toggle-status')).toBeDisabled();
  expect(screen.getByTestId('project-card-delete')).toBeDisabled();
});
