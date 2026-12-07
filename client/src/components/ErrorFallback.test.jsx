// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorFallback } from './ErrorFallback';

test('error-boundary — роль alert, текст и кнопка «Обновить страницу»', () => {
  renderWithProviders(<ErrorFallback />);
  const banner = screen.getByTestId('error-boundary');
  expect(banner).toHaveAttribute('role', 'alert');
  expect(banner).toHaveTextContent('Произошла ошибка');
  const button = screen.getByTestId('error-boundary-reload');
  expect(button).toHaveTextContent('Обновить страницу');
});

test('error-boundary-reload — кнопка перезапускает страницу (window.location.reload)', async () => {
  const onReload = vi.fn();
  const user = userEvent.setup();
  renderWithProviders(<ErrorFallback onReload={onReload} />);
  await user.click(screen.getByTestId('error-boundary-reload'));
  expect(onReload).toHaveBeenCalledTimes(1);
});

test('error-boundary-reload — без пропса кнопка вызывает window.location.reload', async () => {
  const reload = vi.fn();
  const original = window.location;
  try {
    Object.defineProperty(window, 'location', { value: { ...original, reload }, writable: true, configurable: true });
    const user = userEvent.setup();
    renderWithProviders(<ErrorFallback />);
    await user.click(screen.getByTestId('error-boundary-reload'));
    expect(reload).toHaveBeenCalledTimes(1);
  } finally {
    Object.defineProperty(window, 'location', { value: original, writable: true, configurable: true });
  }
});
