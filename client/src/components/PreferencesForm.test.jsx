// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders, mockAuthValue } from '../test/render';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, vi } from 'vitest';
import PreferencesForm from './PreferencesForm';

const UPDATED_USER = { id: 1, email: 'user@gtd.local', role: 'user', emailNotifications: false };

beforeEach(() => {
  mockAuthValue.updateUser = vi.fn().mockResolvedValue(UPDATED_USER);
});

test('preferences-checkbox — флажок отражает user.emailNotifications', () => {
  renderWithProviders(<PreferencesForm />, {
    user: { id: 1, email: 'user@gtd.local', role: 'user', emailNotifications: true },
  });
  expect(screen.getByTestId('preferences-root')).toBeInTheDocument();
  expect(screen.getByTestId('preferences-checkbox')).toBeChecked();
  expect(screen.getByText('Напоминания письмом')).toBeInTheDocument();
});

test('при подписке по умолчанию (поля нет у пользователя) флажок снят', () => {
  renderWithProviders(<PreferencesForm />);
  expect(screen.getByTestId('preferences-checkbox')).not.toBeChecked();
});

test('снятие флажка вызывает updateUser({ emailNotifications: false })', async () => {
  const user = userEvent.setup();
  renderWithProviders(<PreferencesForm />, {
    user: { id: 1, email: 'user@gtd.local', role: 'user', emailNotifications: true },
  });
  await user.click(screen.getByTestId('preferences-checkbox'));
  expect(mockAuthValue.updateUser).toHaveBeenCalledTimes(1);
  expect(mockAuthValue.updateUser).toHaveBeenCalledWith({ emailNotifications: false });
});

test('включение флажка вызывает updateUser({ emailNotifications: true })', async () => {
  const user = userEvent.setup();
  renderWithProviders(<PreferencesForm />);
  await user.click(screen.getByTestId('preferences-checkbox'));
  expect(mockAuthValue.updateUser).toHaveBeenCalledWith({ emailNotifications: true });
});

test('во время сохранения флажок заблокирован и показывается «Сохраняем…»', async () => {
  let resolveSave;
  mockAuthValue.updateUser.mockImplementation(() => new Promise((resolve) => (resolveSave = resolve)));
  const user = userEvent.setup();
  renderWithProviders(<PreferencesForm />);
  await user.click(screen.getByTestId('preferences-checkbox'));
  expect(screen.getByTestId('preferences-checkbox')).toBeDisabled();
  expect(screen.getByText('Сохраняем…')).toBeInTheDocument();
  await act(async () => {
    resolveSave(UPDATED_USER);
  });
  expect(screen.getByTestId('preferences-checkbox')).not.toBeDisabled();
});

test('при ошибке сохранения показывается сообщение, флажок остаётся в прежнем состоянии', async () => {
  mockAuthValue.updateUser.mockRejectedValue({ response: { status: 500 } });
  const user = userEvent.setup();
  renderWithProviders(<PreferencesForm />, {
    user: { id: 1, email: 'user@gtd.local', role: 'user', emailNotifications: true },
  });
  await user.click(screen.getByTestId('preferences-checkbox'));
  expect(await screen.findByTestId('preferences-error')).toHaveTextContent('Ошибка сервера (500)');
  expect(screen.getByTestId('preferences-checkbox')).toBeChecked();
});
