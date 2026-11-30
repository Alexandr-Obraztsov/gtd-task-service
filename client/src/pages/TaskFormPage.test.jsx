// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import TaskFormPage from './TaskFormPage';

const mocks = vi.hoisted(() => ({
  getTask: vi.fn(),
  createTask: vi.fn(),
  replaceTask: vi.fn(),
  listContexts: vi.fn(),
  listProjects: vi.fn(),
}));

vi.mock('../api/tasks', () => ({ getTask: mocks.getTask, createTask: mocks.createTask, replaceTask: mocks.replaceTask }));
vi.mock('../api/contexts', () => ({ listContexts: mocks.listContexts }));
vi.mock('../api/projects', () => ({ listProjects: mocks.listProjects }));

const SAVED = { id: 12, title: 'Купить хлеб', status: 'inbox' };
const EXISTING = {
  id: 9,
  title: 'Существующая',
  notes: 'старые заметки',
  status: 'next',
  dueDate: '2026-07-01T10:00:00.000Z',
  remindAt: null,
  contextId: null,
  projectId: 7,
  waitingFor: 'Ивана',
};

function renderForm(route = '/tasks/new', { user } = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/tasks/new" element={<TaskFormPage />} />
      <Route path="/tasks/:id" element={<div>страница-задачи</div>} />
      <Route path="/tasks/:id/edit" element={<TaskFormPage />} />
      <Route path="/tasks" element={<div>страница-задач</div>} />
    </Routes>,
    { route, user },
  );
}

beforeEach(() => {
  mocks.getTask.mockReset().mockResolvedValue(EXISTING);
  mocks.createTask.mockReset().mockResolvedValue(SAVED);
  mocks.replaceTask.mockReset().mockResolvedValue({ ...SAVED, id: 9 });
  mocks.listContexts.mockReset().mockResolvedValue([{ id: 3, name: 'Дом' }]);
  mocks.listProjects.mockReset().mockResolvedValue({ items: [{ id: 7, name: 'Проект А' }], total: 1 });
});

async function fillTitle(user, title = 'Купить хлеб') {
  await user.type(screen.getByTestId('task-form-title'), title);
}

test('task-form — форма создания отображается с пустым названием', () => {
  renderForm();
  expect(screen.getByTestId('task-form')).toBeInTheDocument();
  expect(screen.getByTestId('task-form-title')).toHaveValue('');
});

test('task-form-title — принимает ввод', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  expect(screen.getByTestId('task-form-title')).toHaveValue('Купить хлеб');
});

test('task-form-notes — принимает ввод', async () => {
  const user = userEvent.setup();
  renderForm();
  await user.type(screen.getByTestId('task-form-notes'), 'батон нарезной');
  expect(screen.getByTestId('task-form-notes')).toHaveValue('батон нарезной');
});

test('task-form-submit — создание отправляет payload по умолчанию и переходит к задаче', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledTimes(1);
  expect(mocks.createTask).toHaveBeenCalledWith({
    title: 'Купить хлеб',
    notes: '',
    status: 'inbox',
    dueDate: null,
    remindAt: null,
    contextId: null,
    projectId: null,
    waitingFor: null,
  });
  expect(await screen.findByText('страница-задачи')).toBeInTheDocument();
});

test('task-form-status — «Запланировано» без срока даёт ошибку и не отправляет', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  fireEvent.change(screen.getByTestId('task-form-status'), { target: { value: 'scheduled' } });
  await user.click(screen.getByTestId('task-form-submit'));
  expect(screen.getByText('Для статуса «Запланировано» нужен срок')).toBeInTheDocument();
  expect(mocks.createTask).not.toHaveBeenCalled();
});

test('task-form-due-date — срок попадает в payload в ISO', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  fireEvent.change(screen.getByTestId('task-form-status'), { target: { value: 'scheduled' } });
  fireEvent.change(screen.getByTestId('task-form-due-date'), { target: { value: '2026-12-31T10:00' } });
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ dueDate: new Date(2026, 11, 31, 10, 0).toISOString() }));
});

test('task-form-remind-at — напоминание попадает в payload в ISO', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  fireEvent.change(screen.getByTestId('task-form-remind-at'), { target: { value: '2026-12-30T09:30' } });
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ remindAt: new Date(2026, 11, 30, 9, 30).toISOString() }));
});

test('task-form-context — выбор контекста попадает в payload числом', async () => {
  const user = userEvent.setup();
  renderForm();
  expect(await screen.findByRole('option', { name: 'Дом' })).toBeInTheDocument();
  await fillTitle(user);
  fireEvent.change(screen.getByTestId('task-form-context'), { target: { value: '3' } });
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ contextId: 3 }));
});

test('task-form-submit — во время сохранения текст «Сохранение…» и кнопка недоступна', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  mocks.createTask.mockReturnValueOnce(new Promise(() => {}));
  await user.click(screen.getByTestId('task-form-submit'));
  const button = screen.getByTestId('task-form-submit');
  expect(button).toHaveTextContent('Сохранение…');
  expect(button).toBeDisabled();
});

test('task-form-cancel — при создании ведёт на «/tasks»', async () => {
  const user = userEvent.setup();
  renderForm();
  const link = screen.getByTestId('task-form-cancel');
  expect(link).toHaveAttribute('href', '/tasks');
  await user.click(link);
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('task-form-title — пустое название даёт ошибку и не отправляет', async () => {
  const user = userEvent.setup();
  renderForm();
  await user.click(screen.getByTestId('task-form-submit'));
  expect(screen.getByText('Введите название задачи')).toBeInTheDocument();
  expect(mocks.createTask).not.toHaveBeenCalled();
});

test('task-form-submit — серверная ошибка валидации показывает общее сообщение и ошибку поля', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  mocks.createTask.mockRejectedValueOnce({
    response: { status: 400, data: { error: { code: 'VALIDATION_ERROR', message: 'Проверьте поля формы', details: [{ field: 'title', message: 'Не более 200 символов' }] } } },
  });
  await user.click(screen.getByTestId('task-form-submit'));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Проверьте поля формы');
  expect(screen.getByText('Не более 200 символов')).toBeInTheDocument();
  expect(screen.getByTestId('task-form-submit')).toBeEnabled();
});

test('редактирование — форма заполнена данными задачи', async () => {
  renderForm('/tasks/9/edit');
  const title = await screen.findByTestId('task-form-title');
  expect(title).toHaveValue('Существующая');
  expect(screen.getByTestId('task-form-notes')).toHaveValue('старые заметки');
  expect(screen.getByTestId('task-form-project')).toHaveValue('7'); // проект подставлен из задачи
  expect(screen.getByTestId('task-form-waiting-for')).toHaveValue('Ивана');
  expect(screen.getByRole('heading', { name: 'Редактирование задачи' })).toBeInTheDocument();
});

test('редактирование — submit вызывает replaceTask с id и переходит к задаче', async () => {
  const user = userEvent.setup();
  renderForm('/tasks/9/edit');
  await screen.findByTestId('task-form-title');
  await user.clear(screen.getByTestId('task-form-title'));
  await user.type(screen.getByTestId('task-form-title'), 'Изменённая');
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.replaceTask).toHaveBeenCalledTimes(1);
  expect(mocks.replaceTask).toHaveBeenCalledWith('9', expect.objectContaining({ title: 'Изменённая' }));
  expect(await screen.findByText('страница-задачи')).toBeInTheDocument();
});

test('task-form-cancel — при редактировании ведёт на «/tasks/:id»', async () => {
  const user = userEvent.setup();
  renderForm('/tasks/9/edit');
  const link = await screen.findByTestId('task-form-cancel');
  expect(link).toHaveAttribute('href', '/tasks/9');
  await user.click(link);
  expect(await screen.findByText('страница-задачи')).toBeInTheDocument();
});

test('редактирование — загрузка показывает «Загружаем задачу…»', () => {
  mocks.getTask.mockReturnValueOnce(new Promise(() => {}));
  renderForm('/tasks/9/edit');
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем задачу…');
});

test('редактирование — ошибка загрузки показывает сообщение без «Повторить»', async () => {
  mocks.getTask.mockRejectedValueOnce({ response: { status: 404, data: { error: { code: 'NOT_FOUND', message: 'Задача не найдена', details: [] } } } });
  renderForm('/tasks/9/edit');
  expect(await screen.findByRole('alert')).toHaveTextContent('Задача не найдена');
  expect(screen.queryByTestId('feedback-retry')).not.toBeInTheDocument();
});

test('task-form-contexts-retry — ошибка загрузки контекстов показывается, повтор загружает их заново', async () => {
  const user = userEvent.setup();
  mocks.listContexts.mockReset().mockRejectedValueOnce(new Error('сеть недоступна')).mockResolvedValue([{ id: 3, name: 'Дом' }]);
  renderForm();
  expect(await screen.findByTestId('task-form-contexts-error')).toHaveTextContent('Не удалось загрузить контексты.');
  expect(screen.queryByRole('option', { name: 'Дом' })).not.toBeInTheDocument();

  await user.click(screen.getByTestId('task-form-contexts-retry'));
  expect(await screen.findByRole('option', { name: 'Дом' })).toBeInTheDocument();
  expect(screen.queryByTestId('task-form-contexts-error')).not.toBeInTheDocument();
});

test('task-form-notes — maxLength 2000 и счётчик «N/2000»', async () => {
  const user = userEvent.setup();
  renderForm();
  const notes = screen.getByTestId('task-form-notes');
  expect(notes).toHaveAttribute('maxLength', '2000');
  expect(screen.getByTestId('task-form-notes-counter')).toHaveTextContent('0/2000');
  await user.type(notes, 'батон');
  expect(screen.getByTestId('task-form-notes-counter')).toHaveTextContent('5/2000');
});

test('task-form-title — название длиной 200 символов проходит клиентскую валидацию', async () => {
  const user = userEvent.setup();
  renderForm();
  await user.type(screen.getByTestId('task-form-title'), 'а'.repeat(200));
  await user.click(screen.getByTestId('task-form-submit'));
  expect(screen.queryByText('Не более 200 символов')).not.toBeInTheDocument(); // мёртвая проверка удалена
  expect(mocks.createTask).toHaveBeenCalledTimes(1);
});

test('task-form-remind-at — напоминание позже срока даёт ошибку и не отправляет', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  fireEvent.change(screen.getByTestId('task-form-due-date'), { target: { value: '2026-12-30T10:00' } });
  fireEvent.change(screen.getByTestId('task-form-remind-at'), { target: { value: '2026-12-31T09:00' } });
  await user.click(screen.getByTestId('task-form-submit'));
  expect(screen.getByText('Напоминание должно быть раньше срока')).toBeInTheDocument();
  expect(mocks.createTask).not.toHaveBeenCalled();
});

test('task-form-remind-at — напоминание, равное сроку, тоже отклоняется', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  fireEvent.change(screen.getByTestId('task-form-due-date'), { target: { value: '2026-12-30T10:00' } });
  fireEvent.change(screen.getByTestId('task-form-remind-at'), { target: { value: '2026-12-30T10:00' } });
  await user.click(screen.getByTestId('task-form-submit'));
  expect(screen.getByText('Напоминание должно быть раньше срока')).toBeInTheDocument();
  expect(mocks.createTask).not.toHaveBeenCalled();
});

test('task-form-remind-at — напоминание раньше срока отправляется без ошибки', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  fireEvent.change(screen.getByTestId('task-form-due-date'), { target: { value: '2026-12-31T10:00' } });
  fireEvent.change(screen.getByTestId('task-form-remind-at'), { target: { value: '2026-12-30T09:00' } });
  await user.click(screen.getByTestId('task-form-submit'));
  expect(screen.queryByText('Напоминание должно быть раньше срока')).not.toBeInTheDocument();
  expect(mocks.createTask).toHaveBeenCalledWith(
    expect.objectContaining({
      dueDate: new Date(2026, 11, 31, 10, 0).toISOString(),
      remindAt: new Date(2026, 11, 30, 9, 0).toISOString(),
    }),
  );
});

describe('проект и waitingFor в форме задачи', () => {
  test('task-form-project — список своих проектов, выбор попадает в payload числом', async () => {
    const user = userEvent.setup();
    renderForm();
    await fillTitle(user);
    const select = screen.getByTestId('task-form-project');
    expect(select).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Без проекта' }).value).toBe('');
    await screen.findByRole('option', { name: 'Проект А' });
    await user.selectOptions(select, '7');
    await user.click(screen.getByTestId('task-form-submit'));
    expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 7 }));
  });

  test('task-form-project — «Без проекта» отправляет projectId: null', async () => {
    const user = userEvent.setup();
    renderForm('/tasks/9/edit');
    await screen.findByTestId('task-form-project');
    const select = screen.getByTestId('task-form-project');
    expect(select).toHaveValue('7');
    await user.selectOptions(select, '');
    await user.click(screen.getByTestId('task-form-submit'));
    expect(mocks.replaceTask).toHaveBeenCalledWith('9', expect.objectContaining({ projectId: null }));
  });

  test('task-form-waiting-for — значение попадает в payload, пустое — null', async () => {
    const user = userEvent.setup();
    renderForm();
    await fillTitle(user);
    const input = screen.getByTestId('task-form-waiting-for');
    expect(input).toHaveAttribute('maxLength', '200');
    await user.type(input, '  ответ подрядчика  ');
    await user.click(screen.getByTestId('task-form-submit'));
    expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ waitingFor: 'ответ подрядчика' }));

    const user2 = userEvent.setup();
    renderForm();
    await user2.type(screen.getByTestId('task-form-title'), 'Ещё задача');
    await user2.click(screen.getByTestId('task-form-submit'));
    expect(mocks.createTask).toHaveBeenLastCalledWith(expect.objectContaining({ waitingFor: null }));
  });

  test('task-form-project — projectId подставляется из параметра ?projectId= при создании', async () => {
    const user = userEvent.setup();
    renderForm('/tasks/new?projectId=7');
    const select = await screen.findByTestId('task-form-project');
    expect(select).toHaveValue('7');
    await user.type(screen.getByTestId('task-form-title'), 'Задача в проект');
    await user.click(screen.getByTestId('task-form-submit'));
    expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 7 }));
  });

  test('task-form-waiting-for — более 200 символов даёт ошибку и не отправляет', async () => {
    const user = userEvent.setup();
    renderForm();
    await fillTitle(user);
    fireEvent.change(screen.getByTestId('task-form-waiting-for'), { target: { value: 'ж'.repeat(201) } });
    await user.click(screen.getByTestId('task-form-submit'));
    expect(screen.getByText('Не более 200 символов')).toBeInTheDocument();
    expect(mocks.createTask).not.toHaveBeenCalled();
  });

  test('task-form-projects-retry — ошибка загрузки проектов показывается, повтор загружает их заново', async () => {
    const user = userEvent.setup();
    mocks.listProjects.mockReset().mockRejectedValueOnce(new Error('сеть недоступна')).mockResolvedValue({ items: [{ id: 7, name: 'Проект А' }], total: 1 });
    renderForm();
    expect(await screen.findByTestId('task-form-projects-error')).toHaveTextContent('Не удалось загрузить проекты.');
    expect(screen.queryByRole('option', { name: 'Проект А' })).not.toBeInTheDocument();

    await user.click(screen.getByTestId('task-form-projects-retry'));
    expect(await screen.findByRole('option', { name: 'Проект А' })).toBeInTheDocument();
    expect(screen.queryByTestId('task-form-projects-error')).not.toBeInTheDocument();
  });
});
