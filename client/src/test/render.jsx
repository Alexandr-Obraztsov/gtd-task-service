import { createElement } from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

// Подменённое значение AuthContext для всех тестов, импортирующих этот модуль.
// Важно: в тестовом файле импортируйте ./test/render первым импортом — тогда
// подмена регистрации сработает раньше, чем модули страниц прочитают AuthContext.
export const mockAuthValue = {
  status: 'authenticated',
  user: { id: 1, email: 'user@gtd.local', role: 'user' },
  expired: false,
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
};

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockAuthValue,
}));

const DEFAULT_USER = { id: 1, email: 'user@gtd.local', role: 'user' };

/**
 * renderWithProviders(ui, { user, status = 'authenticated', route = '/' }).
 * Оборачивает ui в MemoryRouter (route — строка, объект location или их массив)
 * и подменяет AuthContext: компоненты видят status/user и моки login/register/logout.
 */
export function renderWithProviders(ui, { user, status = 'authenticated', route = '/', expired = false } = {}) {
  mockAuthValue.status = status;
  mockAuthValue.user = user ?? (status === 'authenticated' ? DEFAULT_USER : null);
  mockAuthValue.expired = expired; // сеанс, истёкший из-за неудачного refresh (дефект 19)
  mockAuthValue.login.mockReset();
  mockAuthValue.register.mockReset();
  mockAuthValue.logout.mockReset();

  const entries = Array.isArray(route) ? route : [route];
  return render(createElement(MemoryRouter, { initialEntries: entries }, ui));
}
