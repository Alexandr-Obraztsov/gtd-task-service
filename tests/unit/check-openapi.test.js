const { appRouteToOpenApiPath, checkOpenApiSpec } = require('../../scripts/check-openapi');

describe('appRouteToOpenApiPath', () => {
  test('переводит параметры маршрута Express в формат OpenAPI', () => {
    expect(appRouteToOpenApiPath('/tasks')).toBe('/tasks');
    expect(appRouteToOpenApiPath('/users/:id/role')).toBe('/users/{id}/role');
    expect(appRouteToOpenApiPath('/tasks/reminders/due')).toBe('/tasks/reminders/due');
  });
});

describe('checkOpenApiSpec', () => {
  const spec = {
    openapi: '3.0.3',
    paths: {
      '/health': { get: { responses: {} } },
      '/users/{id}/role': { patch: { responses: {} } },
    },
  };

  test('маршрут, совпадающий по методу и пути, считается описанным', () => {
    const coverage = checkOpenApiSpec([{ method: 'GET', path: '/health' }, { method: 'PATCH', path: '/users/:id/role' }], spec);
    expect(coverage[0]).toMatchObject({ described: true, openApiPath: '/health' });
    expect(coverage[1]).toMatchObject({ described: true, openApiPath: '/users/{id}/role' });
  });

  test('отсутствующий путь или метод — не описан', () => {
    const coverage = checkOpenApiSpec(
      [
        { method: 'GET', path: '/contexts/public' },
        { method: 'DELETE', path: '/users/:id' },
      ],
      spec,
    );
    expect(coverage[0]).toMatchObject({ described: false, openApiPath: '/contexts/public' });
    expect(coverage[1]).toMatchObject({ described: false, openApiPath: '/users/{id}' });
  });

  test('пустая спецификация не описывает ничего', () => {
    const coverage = checkOpenApiSpec([{ method: 'GET', path: '/health' }], {});
    expect(coverage[0].described).toBe(false);
  });
});
