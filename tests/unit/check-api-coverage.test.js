const express = require('express');
const { instrumentRouterMounts, collectAppRoutes, buildRouteCallRegExp, collectRouteCoverage } = require('../../scripts/check-api-coverage');
const { MATCHING_CALLS, NON_MATCHING_CALLS } = require('./fixtures/supertest-calls');

describe('collectAppRoutes', () => {
  test('собирает полные пути смонтированных роутеров и методы, как объявлены (с :param)', () => {
    const { mountedPaths, restore } = instrumentRouterMounts();
    try {
      // src/app.js требуется уже под перехватом: пути монтирования
      // записываются в момент вызова router.use.
      const createApp = require('../../src/app');
      const routes = collectAppRoutes(createApp(), mountedPaths);
      expect(routes).toEqual(
        expect.arrayContaining([
          { method: 'GET', path: '/health' },
          { method: 'GET', path: '/health/ready' },
          { method: 'GET', path: '/metrics' },
          { method: 'GET', path: '/dashboard/dashboard.js' },
          { method: 'POST', path: '/debug/sentry-test' },
          { method: 'GET', path: '/api-docs' },
          { method: 'GET', path: '/api-docs/openapi.json' },
          { method: 'POST', path: '/auth/register' },
          { method: 'GET', path: '/auth/me' },
          { method: 'PATCH', path: '/users/:id/role' },
          { method: 'DELETE', path: '/users/:id' },
          { method: 'GET', path: '/contexts/public' },
          { method: 'GET', path: '/tasks/reminders/due' },
          { method: 'PUT', path: '/tasks/:id' },
        ]),
      );
      expect(routes.every((route) => route.method === route.method.toUpperCase())).toBe(true);
    } finally {
      restore();
    }
  });

  test('у вложенных роутеров путь монтирования добавляется к пути маршрута', () => {
    const { mountedPaths, restore } = instrumentRouterMounts();
    try {
      const inner = express.Router();
      inner.get('/:id', () => {});
      const outer = express.Router();
      outer.use('/nested', inner);
      outer.get('/plain', () => {});
      const app = express();
      app.use('/root', outer);
      const routes = collectAppRoutes(app, mountedPaths);
      expect(routes).toEqual([
        { method: 'GET', path: '/root/nested/:id' },
        { method: 'GET', path: '/root/plain' },
      ]);
    } finally {
      restore();
    }
  });
});

describe('buildRouteCallRegExp', () => {
  test.each(MATCHING_CALLS)('%s %s ↔ %s — совпадение есть', (method, routePath, call) => {
    expect(buildRouteCallRegExp(method, routePath).test(call)).toBe(true);
  });

  test.each(NON_MATCHING_CALLS)('%s %s ↔ %s — совпадения нет', (method, routePath, call) => {
    expect(buildRouteCallRegExp(method, routePath).test(call)).toBe(false);
  });
});

describe('collectRouteCoverage', () => {
  test('отмечает маршрут покрытым и запоминает файл теста; непокрытые — НЕТ', () => {
    const routes = [
      { method: 'GET', path: '/health' },
      { method: 'GET', path: '/contexts/public' },
    ];
    const sources = [
      { file: 'tests/a.test.js', text: "await request(app).get('/health');" },
      { file: 'tests/b.test.js', text: "request(app).post('/nowhere')" },
    ];
    const coverage = collectRouteCoverage(routes, sources);
    expect(coverage[0]).toMatchObject({ method: 'GET', path: '/health', covered: true, testFile: 'tests/a.test.js' });
    expect(coverage[1]).toMatchObject({ method: 'GET', path: '/contexts/public', covered: false, testFile: null });
  });
});
