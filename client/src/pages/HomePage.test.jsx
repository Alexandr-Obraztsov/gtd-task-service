// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import HomePage from './HomePage';

// Подменяем источник данных «Напоминаний»: сам хук покрыт своим тестом.
const mockRemindersState = { loading: false, items: [], error: null, reload: vi.fn() };
vi.mock('../hooks/useDueReminders', () => ({
  useDueReminders: () => mockRemindersState,
}));

const TASK = { id: 7, title: 'Оплатить счёт', status: 'waiting', remindAt: '2026-05-01T09:00:00.000Z' };

beforeEach(() => {
  Object.assign(mockRemindersState, { loading: false, items: [], error: null });
  vi.mocked(mockRemindersState.reload).mockClear();
});

test('home-tasks-link — виден авторизованному и ведёт на «/tasks»', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/tasks" element={<div>страница-задач</div>} />
    </Routes>,
  );
  const link = screen.getByTestId('home-tasks-link');
  expect(link).toHaveAttribute('href', '/tasks');
  await user.click(link);
  expect(await screen.findByText('страница-задач')).toBeInTheDocument();
});

test('home-reminder-title — по ссылке на каждое напоминание, ведёт на «/tasks/:id»', () => {
  mockRemindersState.items = [TASK, { ...TASK, id: 8, title: 'Позвонить поставщику' }];
  renderWithProviders(<HomePage />);
  const links = screen.getAllByTestId('home-reminder-title');
  expect(links).toHaveLength(2);
  expect(links[0]).toHaveAttribute('href', '/tasks/7');
  expect(links[1]).toHaveAttribute('href', '/tasks/8');
  expect(links[0]).toHaveTextContent('Оплатить счёт');
});

test('загрузка — спиннер «Загружаем напоминания…»', () => {
  mockRemindersState.loading = true;
  renderWithProviders(<HomePage />);
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем напоминания…');
});

test('ошибка — сообщение с ролью alert и кнопкой «Повторить», повтор вызывает reload', async () => {
  const user = userEvent.setup();
  mockRemindersState.error = { code: 'NETWORK_ERROR', message: 'Нет связи с сервером. Проверьте подключение.' };
  renderWithProviders(<HomePage />);
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('Нет связи с сервером. Проверьте подключение.');
  await user.click(screen.getByTestId('feedback-retry'));
  expect(mockRemindersState.reload).toHaveBeenCalledTimes(1);
});

test('пустой список — «Наступивших напоминаний нет» с подсказкой', () => {
  renderWithProviders(<HomePage />);
  expect(screen.getByText('Наступивших напоминаний нет')).toBeInTheDocument();
  expect(screen.queryByText('Нет просроченных напоминаний')).not.toBeInTheDocument();
  expect(screen.getByText('Список обновляется раз в 30 секунд.')).toBeInTheDocument();
});

test('home-login — анониму ведёт на «/login»', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<div>страница-входа</div>} />
      <Route path="/register" element={<div>страница-регистрации</div>} />
    </Routes>,
    { status: 'anonymous' },
  );
  const link = screen.getByTestId('home-login');
  expect(link).toHaveAttribute('href', '/login');
  await user.click(link);
  expect(await screen.findByText('страница-входа')).toBeInTheDocument();
});

test('home-register — анониму ведёт на «/register»', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<div>страница-входа</div>} />
      <Route path="/register" element={<div>страница-регистрации</div>} />
    </Routes>,
    { status: 'anonymous' },
  );
  const link = screen.getByTestId('home-register');
  expect(link).toHaveAttribute('href', '/register');
  await user.click(link);
  expect(await screen.findByText('страница-регистрации')).toBeInTheDocument();
});

test('анониму показывается промо-блок, авторизованная ветка скрыта', () => {
  renderWithProviders(<HomePage />, { status: 'anonymous' });
  expect(screen.getByRole('heading', { level: 1, name: 'GTD Tasks' })).toBeInTheDocument();
  expect(screen.queryByTestId('home-tasks-link')).not.toBeInTheDocument();
});
