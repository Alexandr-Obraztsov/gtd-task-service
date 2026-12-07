import { beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  setAccessToken: vi.fn(),
  clearAccessToken: vi.fn(),
}));

vi.mock('./http', () => ({ http: mocks.http }));
vi.mock('./tokenStore', () => ({ setAccessToken: mocks.setAccessToken, clearAccessToken: mocks.clearAccessToken }));

import { updatePreferences } from './auth';

const USER = { id: 1, email: 'user@gtd.local', role: 'user', emailNotifications: false };

beforeEach(() => {
  mocks.http.patch.mockReset();
});

test('updatePreferences отправляет PATCH /auth/me с { emailNotifications } и возвращает пользователя', async () => {
  mocks.http.patch.mockResolvedValueOnce({ data: { user: USER } });
  const user = await updatePreferences({ emailNotifications: false });
  expect(user).toEqual(USER);
  expect(mocks.http.patch).toHaveBeenCalledTimes(1);
  expect(mocks.http.patch).toHaveBeenCalledWith('/auth/me', { emailNotifications: false });
});

test('updatePreferences отправляет true при включённой подписке', async () => {
  mocks.http.patch.mockResolvedValueOnce({ data: { user: { ...USER, emailNotifications: true } } });
  await updatePreferences({ emailNotifications: true });
  expect(mocks.http.patch).toHaveBeenCalledWith('/auth/me', { emailNotifications: true });
});
