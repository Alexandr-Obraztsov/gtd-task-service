// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CanceledError } from 'axios';
import { Route, Routes } from 'react-router-dom';
import WeeklyReviewPage from './WeeklyReviewPage';

const mocks = vi.hoisted(() => ({ getWeeklyReview: vi.fn() }));

vi.mock('../api/review', () => ({ getWeeklyReview: mocks.getWeeklyReview }));

// Ответ GET /review/weekly по контракту C2.
const REVIEW = {
  generatedAt: '2026-01-05T12:00:00.000Z',
  period: { from: '2025-12-29T12:00:00.000Z', to: '2026-01-05T12:00:00.000Z' },
  counts: { inbox: 3, next: 2, waiting: 4, scheduled: 5, someday: 1, done: 6 },
  completedLastWeek: 6,
  overdue: [
    { id: 11, title: 'Просроченная задача', status: 'next', dueDate: '2025-12-30T09:00:00.000Z' },
    { id: 12, title: 'Ещё одна просрочка', status: 'scheduled', dueDate: '2026-01-02T09:00:00.000Z' },
  ],
  dueSoon: [{ id: 21, title: 'Задача на неделю', status: 'scheduled', dueDate: '2026-01-08T09:00:00.000Z' }],
  projectsWithoutNext: [{ id: 31, name: 'Переезд', active: 2 }],
  staleWaiting: [{ id: 41, title: 'Старое ожидание', status: 'waiting', waitingFor: 'Ивана', updatedAt: '2025-12-01T10:00:00.000Z' }],
  someday: [{ id: 51, name: 'Отпуск', description: 'Планы на лето' }],
};

const EMPTY_REVIEW = {
  generatedAt: '2026-01-05T12:00:00.000Z',
  period: { from: '2025-12-29T12:00:00.000Z', to: '2026-01-05T12:00:00.000Z' },
  counts: { inbox: 0, next: 0, waiting: 0, scheduled: 0, someday: 0, done: 0 },
  completedLastWeek: 0,
  overdue: [],
  dueSoon: [],
  projectsWithoutNext: [],
  staleWaiting: [],
  someday: [],
};

function renderReview() {
  return renderWithProviders(
    <Routes>
      <Route path="/review" element={<WeeklyReviewPage />} />
    </Routes>,
    { route: '/review' },
  );
}

// Реальный axios при отмене бросает CanceledError; подмена повторяет это поведение.
function reviewSource(source = REVIEW) {
  return (signal) => {
    if (signal?.aborted) return Promise.reject(new CanceledError());
    return Promise.resolve(source);
  };
}

beforeEach(() => {
  mocks.getWeeklyReview.mockReset().mockImplementation(reviewSource());
});

test('загрузка — состояние «Загружаем обзор…» и корень weekly-review-root', () => {
  mocks.getWeeklyReview.mockImplementation(() => new Promise(() => {}));
  renderReview();
  expect(screen.getByTestId('weekly-review-root')).toBeInTheDocument();
  expect(screen.getByText('Загружаем обзор…')).toBeInTheDocument();
});

test('период и время формирования обзора показываются', async () => {
  renderReview();
  expect(await screen.findByTestId('weekly-review-period')).toHaveTextContent(/Период:/);
  expect(screen.getByTestId('weekly-review-generated')).toHaveTextContent(/Данные сформированы:/);
});

test('счётчики задач по статусам показывают числа из ответа', async () => {
  renderReview();
  await screen.findByTestId('weekly-review-counts');
  expect(screen.getByTestId('weekly-review-count-inbox')).toHaveTextContent('3');
  expect(screen.getByTestId('weekly-review-count-next')).toHaveTextContent('2');
  expect(screen.getByTestId('weekly-review-count-waiting')).toHaveTextContent('4');
  expect(screen.getByTestId('weekly-review-count-scheduled')).toHaveTextContent('5');
  expect(screen.getByTestId('weekly-review-count-someday')).toHaveTextContent('1');
  expect(screen.getByTestId('weekly-review-count-done')).toHaveTextContent('6');
});

test('weekly-review-link-inbox — «Разобрать входящие (N)» ведёт на /inbox', async () => {
  renderReview();
  const link = await screen.findByTestId('weekly-review-link-inbox');
  expect(link).toHaveAttribute('href', '/inbox');
  expect(link).toHaveTextContent('Разобрать входящие (3)');
});

test('weekly-review-link-scheduled — «Запланированные (N)» ведёт на /tasks?status=scheduled', async () => {
  renderReview();
  const link = await screen.findByTestId('weekly-review-link-scheduled');
  expect(link).toHaveAttribute('href', '/tasks?status=scheduled');
  expect(link).toHaveTextContent('Запланированные (5)');
});

test('weekly-review-link-waiting — «Жду (N)» ведёт на /tasks?status=waiting', async () => {
  renderReview();
  const link = await screen.findByTestId('weekly-review-link-waiting');
  expect(link).toHaveAttribute('href', '/tasks?status=waiting');
  expect(link).toHaveTextContent('Жду (4)');
});

test('weekly-review-link-someday — «Когда-нибудь (N)» ведёт на /tasks?status=someday', async () => {
  renderReview();
  const link = await screen.findByTestId('weekly-review-link-someday');
  expect(link).toHaveAttribute('href', '/tasks?status=someday');
  expect(link).toHaveTextContent('Когда-нибудь (1)');
});

test('weekly-review-link-done — «Выполнено за неделю: N» ведёт на /tasks?status=done', async () => {
  renderReview();
  const link = await screen.findByTestId('weekly-review-link-done');
  expect(link).toHaveAttribute('href', '/tasks?status=done');
  expect(link).toHaveTextContent('Выполнено за неделю: 6');
});

test('список просроченных — задачи со ссылками на карточку и подписью «Просрочено: дата»', async () => {
  renderReview();
  const list = await screen.findByTestId('weekly-review-overdue-list');
  expect(list).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Просроченная задача' })).toHaveAttribute('href', '/tasks/11');
  expect(screen.getByRole('link', { name: 'Ещё одна просрочка' })).toHaveAttribute('href', '/tasks/12');
  expect(screen.getAllByText(/Просрочено:/).length).toBe(2);
});

test('список предстоящих — задача со ссылкой и подписью «Срок: дата»', async () => {
  renderReview();
  const list = await screen.findByTestId('weekly-review-due-soon-list');
  expect(list).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Задача на неделю' })).toHaveAttribute('href', '/tasks/21');
  expect(screen.getByText(/Срок:/)).toBeInTheDocument();
});

test('список застрявших ожиданий — «Ждём: …» и дата обновления', async () => {
  renderReview();
  const list = await screen.findByTestId('weekly-review-stale-list');
  expect(list).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Старое ожидание' })).toHaveAttribute('href', '/tasks/41');
  expect(screen.getByText(/Ждём: Ивана/)).toBeInTheDocument();
});

test('проекты «Когда-нибудь» — ссылки на проект и описание', async () => {
  renderReview();
  const list = await screen.findByTestId('weekly-review-someday-list');
  expect(list).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Отпуск' })).toHaveAttribute('href', '/projects/51');
  expect(screen.getByText('Планы на лето')).toBeInTheDocument();
});

test('проекты без следующего действия — ссылки на проект и число незавершённых задач', async () => {
  renderReview();
  const list = await screen.findByTestId('weekly-review-without-next-list');
  expect(list).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Переезд' })).toHaveAttribute('href', '/projects/31');
  expect(screen.getByText('Незавершённых задач: 2')).toBeInTheDocument();
});

test('пустой обзор — состояние «Дел для обзора нет» вместо списков', async () => {
  mocks.getWeeklyReview.mockImplementation(reviewSource(EMPTY_REVIEW));
  renderReview();
  expect(await screen.findByText('Дел для обзора нет')).toBeInTheDocument();
  expect(screen.queryByTestId('weekly-review-counts')).not.toBeInTheDocument();
  expect(screen.queryByTestId('weekly-review-checklist')).not.toBeInTheDocument();
});

test('ошибка загрузки — баннер с сообщением, повтор загружает данные', async () => {
  mocks.getWeeklyReview.mockRejectedValueOnce({ response: { status: 500, data: { error: { code: 'HTTP_ERROR', message: 'Ошибка сервера (500)' } } } });
  renderReview();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Ошибка сервера (500)');
  await userEvent.setup().click(screen.getByTestId('feedback-retry'));
  expect(await screen.findByTestId('weekly-review-period')).toBeInTheDocument();
  expect(mocks.getWeeklyReview).toHaveBeenCalledTimes(2);
});

test('weekly-review-refresh — «Обновить» запрашивает обзор повторно и недоступна во время загрузки', async () => {
  renderReview();
  await screen.findByTestId('weekly-review-period');
  // Второй запрос держим незавершённым — кнопка должна блокироваться на время загрузки.
  let resolveSecond;
  mocks.getWeeklyReview.mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
  const user = userEvent.setup();
  await user.click(screen.getByTestId('weekly-review-refresh'));
  await waitFor(() => expect(screen.getByTestId('weekly-review-refresh')).toBeDisabled());
  resolveSecond(REVIEW);
  await screen.findByTestId('weekly-review-period');
  await waitFor(() => expect(mocks.getWeeklyReview).toHaveBeenCalledTimes(2));
  expect(screen.getByTestId('weekly-review-refresh')).toBeEnabled();
});

test('отменённый запрос (переход со страницы) не показывает ошибку', async () => {
  mocks.getWeeklyReview.mockRejectedValueOnce(new CanceledError());
  renderReview();
  await waitFor(() => expect(mocks.getWeeklyReview).toHaveBeenCalled());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
