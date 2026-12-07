const request = require('supertest');
const createApp = require('../src/app');
const { loadFresh } = require('./helpers/loadFresh');
const { prepareDatabase, closeDatabase } = require('./helpers/db');

// Маршрут | случаи (код ответа) | названия тестов
// GET /health/ready | 200 (БД доступна: status ok, checks.database.status up), 503 (БД недоступна: status unavailable, checks.database.status down без утечки деталей) | «readiness отвечает 200, когда база доступна», «readiness отвечает 503, когда база недоступна», «503 не раскрывает текст ошибки базы»

const app = createApp();

// Приложение с недоступной базой: отдельный модульный реестр и DATABASE_URL
// на закрытом порт — routes читают переменные при загрузке модулей.
function loadDeadApp() {
  const createDeadApp = loadFresh(require.resolve('../src/app'), {
    DATABASE_URL: 'postgres://gtd:gtd_dev_password@127.0.0.1:1/none',
  });
  return createDeadApp();
}

beforeAll(prepareDatabase);
afterAll(closeDatabase);

describe('GET /health/ready — доступность базы', () => {
  test('readiness отвечает 200, когда база доступна', async () => {
    const response = await request(app).get('/health/ready');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.checks.database.status).toBe('up');
    expect(typeof response.body.uptimeSeconds).toBe('number');
  });

  test('readiness отвечает 503, когда база недоступна', async () => {
    const deadApp = loadDeadApp();

    const response = await request(deadApp).get('/health/ready');

    expect(response.status).toBe(503);
    expect(response.body.status).toBe('unavailable');
    expect(response.body.checks.database.status).toBe('down');
  });

  test('503 не раскрывает текст ошибки базы', async () => {
    const deadApp = loadDeadApp();

    const response = await request(deadApp).get('/health/ready');

    expect(response.status).toBe(503);
    expect(JSON.stringify(response.body)).not.toMatch(/postgres|ECONNREFUSED|127\.0\.0\.1/);
  });
});
