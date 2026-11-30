const request = require('supertest');
const { loadFresh } = require('./helpers/loadFresh');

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
