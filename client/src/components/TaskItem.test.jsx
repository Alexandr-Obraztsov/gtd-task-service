// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TaskItem } from './TaskItem';

// Срок в будущем: обычная незавершённая задача не просрочена.
const TASK = { id: 5, title: 'Написать отчёт', notes: '', status: 'inbox', dueDate: '2100-06-01T10:00:00.000Z', contextId: null };
// Срок в прошлом: при статусе не done задача просрочена.
const PAST_DUE = '2000-01-01T10:00:00.000Z';

function renderItem(task = TASK, { canDelete = true, onToggle = vi.fn(), onRemove = vi.fn(), contextName = null, projectName = null } = {}) {
  return {
    onToggle,
    onRemove,
    ...renderWithProviders(<ul><TaskItem task={task} contextName={contextName} projectName={projectName} canDelete={canDelete} onToggle={onToggle} onRemove={onRemove} /></ul>),
  };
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

describe('просрочка', () => {
  test('task-item-overdue — незавершённая задача с прошлым сроком: класс task-item--overdue и подпись «Просрочено: <дата>»', () => {
    const { container } = renderItem({ ...TASK, dueDate: PAST_DUE });
    expect(screen.getByTestId('task-item-overdue')).toHaveTextContent('Просрочено:');
    expect(screen.getByTestId('task-item-overdue')).toHaveTextContent('2000');
    expect(container.querySelector('li.task-item')).toHaveClass('task-item--overdue');
  });

  test('выполненная задача не помечается просроченной, даже если срок прошёл', () => {
    renderItem({ ...TASK, dueDate: PAST_DUE, status: 'done' });
    expect(screen.queryByTestId('task-item-overdue')).not.toBeInTheDocument();
  });

  test('задача с будущим сроком не помечается просроченной', () => {
    renderItem(TASK);
    expect(screen.queryByTestId('task-item-overdue')).not.toBeInTheDocument();
  });

  test('задача без срока не помечается просроченной', () => {
    renderItem({ ...TASK, dueDate: null });
    expect(screen.queryByTestId('task-item-overdue')).not.toBeInTheDocument();
  });
});

describe('контекст и проект в строке', () => {
  test('task-item-context — ссылка на фильтр задач по контексту с именем', () => {
    renderItem({ ...TASK, contextId: 3 }, { contextName: 'Дом' });
    const link = screen.getByTestId('task-item-context');
    expect(link).toHaveAttribute('href', '/tasks?contextId=3');
    expect(link).toHaveTextContent('Дом');
  });

  test('task-item-context — без загруженного имени показывается резервная подпись', () => {
    renderItem({ ...TASK, contextId: 3 }, { contextName: null });
    expect(screen.getByTestId('task-item-context')).toHaveTextContent('Контекст #3');
  });

  test('task-item-context — у задачи без контекста ссылки нет', () => {
    renderItem(TASK);
    expect(screen.queryByTestId('task-item-context')).not.toBeInTheDocument();
  });

  test('task-item-project — ссылка на карточку проекта с именем', () => {
    renderItem({ ...TASK, projectId: 7 }, { projectName: 'Переезд' });
    const link = screen.getByTestId('task-item-project');
    expect(link).toHaveAttribute('href', '/projects/7');
    expect(link).toHaveTextContent('Переезд');
  });

  test('task-item-project — без загруженного имени показывается резервная подпись', () => {
    renderItem({ ...TASK, projectId: 7 }, { projectName: null });
    expect(screen.getByTestId('task-item-project')).toHaveTextContent('Проект #7');
  });

  test('task-item-project — у задачи без проекта ссылки нет', () => {
    renderItem(TASK);
    expect(screen.queryByTestId('task-item-project')).not.toBeInTheDocument();
  });
});

describe('ожидание', () => {
  test('task-item-waiting — «Ждём: <кого>» для задачи со waitingFor', () => {
    renderItem({ ...TASK, status: 'waiting', waitingFor: 'Ивана' });
    expect(screen.getByTestId('task-item-waiting')).toHaveTextContent('Ждём: Ивана');
  });

  test('task-item-waiting — у задачи без waitingFor подписи нет', () => {
    renderItem(TASK);
    expect(screen.queryByTestId('task-item-waiting')).not.toBeInTheDocument();
  });
});
