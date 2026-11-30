// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes } from 'react-router-dom';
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
  projectId: 4,
  waitingFor: 'Поставщик',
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
  mocks.listProjects.mockReset().mockResolvedValue({ items: [{ id: 4, name: 'Переезд' }, { id: 7, name: 'Ремонт' }], total: 2 });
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

// Поля формы — записываемые поля задачи из контракта C2 (contract.md):
// title, notes, status, dueDate, remindAt, contextId, projectId, waitingFor.
describe('форма задачи по контракту C2', () => {
  test('task-form-payload — createTask получает ровно записываемые поля контракта C2', async () => {
    const user = userEvent.setup();
    renderForm();
    await fillTitle(user);
    await user.click(screen.getByTestId('task-form-submit'));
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
  });

  test('task-form-payload — replaceTask получает ровно записываемые поля контракта C2', async () => {
    const user = userEvent.setup();
    renderForm('/tasks/9/edit');
    await screen.findByTestId('task-form-title');
    await user.clear(screen.getByTestId('task-form-title'));
    await user.type(screen.getByTestId('task-form-title'), 'Изменённая');
    await user.click(screen.getByTestId('task-form-submit'));
    expect(mocks.replaceTask).toHaveBeenCalledWith('9', {
      title: 'Изменённая',
      notes: 'старые заметки',
      status: 'next',
      dueDate: '2026-07-01T10:00:00.000Z',
      remindAt: null,
      contextId: null,
      projectId: 4,
      waitingFor: 'Поставщик',
    });
  });

  test('task-form-project и task-form-waiting-for — поля «Проект» и «Ждём» в форме есть', () => {
    renderForm();
    expect(screen.getByTestId('task-form-project')).toBeInTheDocument();
    expect(screen.getByTestId('task-form-waiting-for')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Без проекта' })).toBeInTheDocument();
  });

  test('task-form-project — свои проекты запрашиваются с limit 100', async () => {
    renderForm();
    expect(mocks.listProjects).toHaveBeenCalledWith({ limit: 100 }, expect.any(AbortSignal));
    expect(await screen.findByRole('option', { name: 'Ремонт' })).toBeInTheDocument();
    expect(mocks.listContexts).toHaveBeenCalledTimes(1);
  });
});

test('task-form-project — выбор проекта попадает в payload числом', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  fireEvent.change(screen.getByTestId('task-form-project'), { target: { value: '7' } });
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 7 }));
});

test('task-form-waiting-for — текст попадает в payload, пустое поле — null', async () => {
  const user = userEvent.setup();
  renderForm();
  await fillTitle(user);
  await user.type(screen.getByTestId('task-form-waiting-for'), 'Склад до пятницы');
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ waitingFor: 'Склад до пятницы' }));
});

test('task-form-waiting-for — значение обрезается по краям и ограничено 200 символами', async () => {
  const user = userEvent.setup();
  renderForm();
  expect(screen.getByTestId('task-form-waiting-for')).toHaveAttribute('maxLength', '200');
  await fillTitle(user);
  await user.type(screen.getByTestId('task-form-waiting-for'), '  Склад  ');
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ waitingFor: 'Склад' }));
});

test('task-form-project — «?projectId=» предзаполняет проект (ссылка из карточки проекта)', async () => {
  const user = userEvent.setup();
  renderForm('/tasks/new?projectId=7');
  await fillTitle(user);
  expect(screen.getByTestId('task-form-project')).toHaveValue('7');
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 7, waitingFor: null }));
});

test('task-form-project — нечисловой «?projectId=» игнорируется, отправляется null', async () => {
  const user = userEvent.setup();
  renderForm('/tasks/new?projectId=abc');
  await fillTitle(user);
  expect(screen.getByTestId('task-form-project')).toHaveValue('');
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: null }));
});

test('редактирование — проект и «Ждём» заполняются данными задачи', async () => {
  renderForm('/tasks/9/edit');
  await screen.findByTestId('task-form-title');
  expect(screen.getByTestId('task-form-project')).toHaveValue('4');
  expect(screen.getByTestId('task-form-waiting-for')).toHaveValue('Поставщик');
});

test('task-form-projects-retry — ошибка загрузки проектов показывается, повтор загружает их заново', async () => {
  const user = userEvent.setup();
  mocks.listProjects.mockReset().mockRejectedValueOnce(new Error('сеть недоступна')).mockResolvedValue({ items: [{ id: 7, name: 'Ремонт' }], total: 1 });
  renderForm();
  expect(await screen.findByTestId('task-form-projects-error')).toHaveTextContent('Не удалось загрузить проекты.');
  expect(screen.queryByRole('option', { name: 'Ремонт' })).not.toBeInTheDocument();

  await user.click(screen.getByTestId('task-form-projects-retry'));
  expect(await screen.findByRole('option', { name: 'Ремонт' })).toBeInTheDocument();
  expect(screen.queryByTestId('task-form-projects-error')).not.toBeInTheDocument();
});

// Замечание 5а ревью: «?projectId=» синхронизируется с URL эффектом — переход по
// ссылке на уже открытую форму не перемонтирует компонент, одного начального
// состояния недостаточно. Ссылка ведёт с /tasks/new на ту же форму с параметром.
function FormWithLinks() {
  return (
    <>
      <Link to="/tasks/new?projectId=7">открыть с проектом</Link>
      <Link to="/tasks/new">открыть без проекта</Link>
      <TaskFormPage />
    </>
  );
}

function renderFormWithLinks(route = '/tasks/new') {
  return renderWithProviders(
    <Routes>
      <Route path="/tasks/new" element={<FormWithLinks />} />
      <Route path="/tasks/:id" element={<div>страница-задачи</div>} />
    </Routes>,
    { route },
  );
}

test('task-form-project — «?projectId=» применяется и на уже открытой форме, без перемонтирования', async () => {
  const user = userEvent.setup();
  renderFormWithLinks();
  // Селект показывает значение, только когда опции проектов уже загружены.
  expect(await screen.findByRole('option', { name: 'Ремонт' })).toBeInTheDocument();
  expect(screen.getByTestId('task-form-project')).toHaveValue('');

  await user.click(screen.getByRole('link', { name: 'открыть с проектом' }));
  expect(screen.getByTestId('task-form-project')).toHaveValue('7');

  await fillTitle(user);
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 7 }));
});

test('task-form-project — снятие «?projectId=» с URL сбрасывает предзаполненный проект', async () => {
  const user = userEvent.setup();
  renderFormWithLinks('/tasks/new?projectId=7');
  expect(await screen.findByRole('option', { name: 'Ремонт' })).toBeInTheDocument();
  expect(screen.getByTestId('task-form-project')).toHaveValue('7');

  await user.click(screen.getByRole('link', { name: 'открыть без проекта' }));
  expect(screen.getByTestId('task-form-project')).toHaveValue('');

  await fillTitle(user);
  await user.click(screen.getByTestId('task-form-submit'));
  expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: null }));
});
