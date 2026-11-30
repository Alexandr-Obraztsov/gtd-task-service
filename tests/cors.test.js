const request = require('supertest');
const { loadFresh } = require('./helpers/loadFresh');

// Маршрут | случаи (код ответа) | названия тестов
// OPTIONS /tasks/1 (preflight) | 204 (разрешённый Origin: allow-origin, allow-credentials, allow-methods), 403 (чужой Origin) | «preflight для PUT с разрешённого источника проходит», «preflight с чужого источника отклоняется (403)»
// GET /tasks | 403 CORS_REJECTED (чужой Origin), 401 TOKEN_MISSING (разрешённый Origin проходит дальше с заголовками allow-origin/allow-credentials) | «GET с чужого источника отклоняется 403 CORS_REJECTED», «GET с разрешённого источника проходит дальше (до 401 без токена) с заголовком allow-origin»
// POST /auth/login | 403 CORS_REJECTED (чужой Origin) | «POST с чужого источника отклоняется 403 CORS_REJECTED»

// src/app.js требуется заново для каждого сценария: middleware CORS читает
// переменные окружения при загрузке модуля.
function loadApp(overrides) {
  const createApp = loadFresh(require.resolve('../src/app'), overrides);
  return createApp();
}

function preflight(app, origin, method) {
  return request(app)
    .options('/tasks/1')
    .set('Origin', origin)
    .set('Access-Control-Request-Method', method)
    .set('Access-Control-Request-Headers', 'authorization,content-type');
}

describe('CORS preflight', () => {
  test('preflight для PUT с разрешённого источника проходит', async () => {
    const app = loadApp();
    const res = await preflight(app, 'https://gtd-client.example.app', 'PUT');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://gtd-client.example.app');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['access-control-allow-methods']).toMatch(/PUT/);
  });

  test('preflight с чужого источника отклоняется (403)', async () => {
    const app = loadApp();
    const res = await preflight(app, 'https://evil.example.com', 'PUT');
    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('CORS на реальных запросах (не только preflight)', () => {
  test('GET с чужого источника отклоняется 403 CORS_REJECTED', async () => {
    const app = loadApp();
    const res = await request(app).get('/tasks').set('Origin', 'https://evil.example.com');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CORS_REJECTED');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('POST с чужого источника отклоняется 403 CORS_REJECTED', async () => {
    const app = loadApp();
    const res = await request(app)
      .post('/auth/login')
      .set('Origin', 'https://evil.example.com')
      .send({ email: 'someone@jest.gtd.test', password: 'Test#Pass123' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CORS_REJECTED');
  });

  test('GET с разрешённого источника проходит дальше (до 401 без токена) с заголовком allow-origin', async () => {
    const app = loadApp();
    const res = await request(app).get('/tasks').set('Origin', 'https://gtd-client.example.app');
    expect(res.status).toBe(401);
    expect(res.headers['access-control-allow-origin']).toBe('https://gtd-client.example.app');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});
