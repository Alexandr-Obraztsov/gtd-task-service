const request = require('supertest');
const createApp = require('../src/app');
const { prepareDatabase, closeDatabase } = require('./helpers/db');

// Маршрут | случаи (код ответа) | названия тестов
// GET /api-docs | 301 (перенаправление на /api-docs/), 200 (HTML Swagger UI с заголовком «GTD Task Service API», усиленные заголовки безопасности: CSP и frameguard DENY), 400 (лишний query-параметр) | «GET /api-docs без слеша перенаправляет…», «GET /api-docs отдаёт HTML Swagger UI с названием», «GET /api-docs отдаёт усиленные заголовки безопасности», «GET /api-docs: лишний query-параметр даёт 400»
// GET /api-docs/openapi.json | 200 (валидная спецификация: openapi, info, пути задач) | «openapi.json отдаёт валидную спецификацию»
//
// Оба маршрута публичны (без аутентификации): 401 не предусмотрен.

const app = createApp();

beforeAll(prepareDatabase);
afterAll(closeDatabase);

describe('GET /api-docs (Swagger UI)', () => {
  test('GET /api-docs без слеша перенаправляет на /api-docs/ (301)', async () => {
    const response = await request(app).get('/api-docs');
    expect(response.status).toBe(301);
    expect(response.headers.location).toBe('/api-docs/');
  });

  test('GET /api-docs отдаёт HTML Swagger UI с названием', async () => {
    const response = await request(app).get('/api-docs/');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toContain('GTD Task Service API');
    expect(response.text).toContain('swagger');
  });

  test('GET /api-docs отдаёт усиленные заголовки безопасности', async () => {
    const response = await request(app).get('/api-docs/');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  test('GET /api-docs: лишний query-параметр даёт 400', async () => {
    const response = await request(app).get('/api-docs/?debug=1');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api-docs/openapi.json', () => {
  test('openapi.json отдаёт валидную спецификацию', async () => {
    const response = await request(app).get('/api-docs/openapi.json');
    expect(response.status).toBe(200);
    expect(response.body.openapi).toEqual(expect.any(String));
    expect(response.body.info).toBeDefined();
    expect(response.body.info.title).toEqual(expect.any(String));
    expect(Object.keys(response.body.paths)).toEqual(expect.arrayContaining(['/tasks', '/auth/login', '/api-docs']));
  });
});
