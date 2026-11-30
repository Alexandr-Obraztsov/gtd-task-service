import { afterEach, describe, expect, test, vi } from 'vitest';

// API_URL вычисляется при загрузке модуля из import.meta.env, поэтому для
// каждого варианта переменной модуль перечитывается заново.
async function loadConfig(apiUrl) {
  vi.resetModules();
  if (apiUrl === undefined) {
    delete import.meta.env.VITE_API_URL;
  } else {
    import.meta.env.VITE_API_URL = apiUrl;
  }
  return import('./config');
}

afterEach(() => {
  delete import.meta.env.VITE_API_URL;
});

describe('config: API_URL', () => {
  test('без переменной — значение по умолчанию http://localhost:3000', async () => {
    const { API_URL } = await loadConfig(undefined);
    expect(API_URL).toBe('http://localhost:3000');
  });

  test('переменная сборки используется как базовый URL', async () => {
    const { API_URL } = await loadConfig('http://api.example.com');
    expect(API_URL).toBe('http://api.example.com');
  });

  test('завершающие слеши срезаются', async () => {
    const { API_URL } = await loadConfig('http://api.example.com/');
    expect(API_URL).toBe('http://api.example.com');
    const { API_URL: multi } = await loadConfig('http://api.example.com///');
    expect(multi).toBe('http://api.example.com');
  });
});
