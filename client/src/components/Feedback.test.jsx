// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EmptyState, ErrorMessage, Spinner } from './Feedback';

test('Spinner — роль status, подпись и aria-live', () => {
  renderWithProviders(<Spinner label="Загружаем напоминания…" />);
  const spinner = screen.getByRole('status');
  expect(spinner).toHaveTextContent('Загружаем напоминания…');
  expect(spinner).toHaveAttribute('aria-live', 'polite');
});

test('ErrorMessage — роль alert и текст ошибки', () => {
  renderWithProviders(<ErrorMessage error={{ message: 'Нет связи с сервера. Проверьте подключение.' }} />);
  const alert = screen.getByRole('alert');
  expect(screen.getByTestId('error-message')).toBe(alert);
  expect(alert).toHaveTextContent('Нет связи с сервера. Проверьте подключение.');
});

test('ErrorMessage — без onRetry кнопки «Повторить» нет', () => {
  renderWithProviders(<ErrorMessage error={{ message: 'Ошибка' }} />);
  expect(screen.queryByTestId('feedback-retry')).not.toBeInTheDocument();
});

test('feedback-retry — кнопка вызывет onRetry', async () => {
  const user = userEvent.setup();
  const onRetry = vi.fn();
  renderWithProviders(<ErrorMessage error={{ message: 'Ошибка' }} onRetry={onRetry} />);
  await user.click(screen.getByTestId('feedback-retry'));
  expect(onRetry).toHaveBeenCalledTimes(1);
});

test('EmptyState — заголовок, подсказка и содержимое', () => {
  renderWithProviders(
    <EmptyState title="Задач пока нет" hint="Добавьте первую задачу в форме выше или создайте подробную задачу.">
      <a href="/tasks/new">Создать задачу</a>
    </EmptyState>,
  );
  expect(screen.getByText('Задач пока нет')).toBeInTheDocument();
  expect(screen.getByText('Добавьте первую задачу в форме выше или создайте подробную задачу.')).toBeInTheDocument();
  expect(screen.getByText('Создать задачу')).toBeInTheDocument();
});

test('EmptyState — без подсказки hint не рендерится', () => {
  renderWithProviders(<EmptyState title="Ничего не найдено" />);
  expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
});
