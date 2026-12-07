import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAccessToken: vi.fn(() => null),
  setAccessToken: vi.fn(),
  clearAccessToken: vi.fn(),
}));

vi.mock('./tokenStore', () => mocks);

import { http, refreshSession, setSessionExpiredHandler } from './http';

// Подменяем транспорт axios: перехватчики работают на реальном инстансе.
const adapter = vi.fn();

function respond(config, status, data) {
  const response = { data, status, statusText: String(status), headers: {}, config };
  if (status >= 200 && status < 300) return Promise.resolve(response);
  return Promise.reject(new AxiosError(`Request failed with status code ${status}`, status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST', config, null, response));
}

function respondWith(spec) {
  adapter.mockImplementation((config) => {
    const key = `${config.method}:${config.url}`;
    const handler = spec[key];
    if (!handler) throw new Error(`Нет заглушки для ${key}`);
    return handler(config);
  });
}

beforeEach(() => {
  adapter.mockReset();
  http.defaults.adapter = adapter;
  mocks.getAccessToken.mockReset().mockReturnValue(null);
  mocks.setAccessToken.mockReset();
  mocks.clearAccessToken.mockReset();
});

afterEach(() => {
  setSessionExpiredHandler(() => {});
});

test('запрос-перехватчик добавляет Authorization из памяти токенов', async () => {
  mocks.getAccessToken.mockReturnValue('tok-1');
  respondWith({ 'get:/tasks': (config) => respond(config, 200, { items: [] }) });
  await http.get('/tasks');
  const config = adapter.mock.calls[0][0];
  expect(config.headers.Authorization).toBe('Bearer tok-1');
});

test('без токена заголовок Authorization не ставится', async () => {
  respondWith({ 'get:/tasks': (config) => respond(config, 200, { items: [] }) });
  await http.get('/tasks');
  const config = adapter.mock.calls[0][0];
  expect(AxiosHeaders.from(config.headers).has('Authorization')).toBe(false);
});

test('refreshSession обновляет access-токен; параллельные вызовы не дублируют запрос', async () => {
  respondWith({ 'post:/auth/refresh': (config) => respond(config, 200, { accessToken: 'tok-2', user: { id: 1 } }) });
  const [first, second] = await Promise.all([refreshSession(), refreshSession()]);
  const refreshCalls = adapter.mock.calls.filter(([config]) => config.url === '/auth/refresh');
  expect(refreshCalls).toHaveLength(1); // синглтон-промис
  expect(first).toEqual(second);
  expect(mocks.setAccessToken).toHaveBeenCalledWith('tok-2');
});

test('401 TOKEN_EXPIRED: сеанс обновляется, исходный запрос повторяется один раз', async () => {
  let tasksCalls = 0;
  respondWith({
    'post:/auth/refresh': (config) => respond(config, 200, { accessToken: 'tok-2', user: { id: 1 } }),
    'get:/tasks': (config) => {
      tasksCalls += 1;
      if (tasksCalls === 1) return respond(config, 401, { error: { code: 'TOKEN_EXPIRED', message: 'Токен истёк' } });
      return respond(config, 200, { items: [{ id: 1 }] });
    },
  });
  const { data } = await http.get('/tasks');
  expect(data.items).toHaveLength(1);
  expect(tasksCalls).toBe(2); // исходный + один повтор
  const refreshCalls = adapter.mock.calls.filter(([config]) => config.url === '/auth/refresh');
  expect(refreshCalls).toHaveLength(1);
  expect(mocks.setAccessToken).toHaveBeenCalledWith('tok-2');
});

test('повторный 401 на повторе не запускает второй refresh', async () => {
  respondWith({
    'post:/auth/refresh': (config) => respond(config, 200, { accessToken: 'tok-2', user: { id: 1 } }),
    'get:/tasks': (config) => respond(config, 401, { error: { code: 'TOKEN_EXPIRED', message: 'Токен истёк' } }),
  });
  await expect(http.get('/tasks')).rejects.toThrow();
  const refreshCalls = adapter.mock.calls.filter(([config]) => config.url === '/auth/refresh');
  expect(refreshCalls).toHaveLength(1); // refresh один, повтора после повтора нет
});

test('неудачный refresh: токен сброшен, обработчик истечения сеанса вызван, запрос отклонён', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  respondWith({
    'post:/auth/refresh': (config) => respond(config, 401, { error: { code: 'UNAUTHORIZED', message: 'Нет сеанса' } }),
    'get:/tasks': (config) => respond(config, 401, { error: { code: 'TOKEN_EXPIRED', message: 'Токен истёк' } }),
  });
  await expect(http.get('/tasks')).rejects.toThrow();
  expect(mocks.clearAccessToken).toHaveBeenCalledTimes(1);
  expect(onExpired).toHaveBeenCalledTimes(1);
  expect(mocks.setAccessToken).not.toHaveBeenCalled();
});

test('skipAuthRefresh-запросы не запускают обновление сеанса', async () => {
  respondWith({ 'post:/auth/login': (config) => respond(config, 401, { error: { code: 'TOKEN_EXPIRED', message: 'Токен истёк' } }) });
  await expect(http.post('/auth/login', { email: 'a@b.c', password: 'x' }, { skipAuthRefresh: true })).rejects.toThrow();
  const refreshCalls = adapter.mock.calls.filter(([config]) => config.url === '/auth/refresh');
  expect(refreshCalls).toHaveLength(0);
  expect(mocks.clearAccessToken).not.toHaveBeenCalled();
});

test('401 без кода TOKEN_EXPIRED не запускает обновление сеанса', async () => {
  respondWith({ 'get:/tasks/5': (config) => respond(config, 401, { error: { code: 'UNAUTHORIZED', message: 'Нет заголовка' } }) });
  await expect(http.get('/tasks/5')).rejects.toThrow();
  const refreshCalls = adapter.mock.calls.filter(([config]) => config.url === '/auth/refresh');
  expect(refreshCalls).toHaveLength(0);
});
