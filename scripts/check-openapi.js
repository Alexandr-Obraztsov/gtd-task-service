// Механическая проверка полноты OpenAPI: тот же список маршрутов приложения,
// что и в check-api-coverage, сверяется с docs/openapi.json по методу и пути
// (`:param` в коде соответствует `{param}` в описании). Печатает таблицу
// «маршрут | описан в openapi».
// Без флагов — код выхода 1, если есть неописанные маршруты;
// с --report — всегда 0 (только отчёт).
const path = require('node:path');
const {
  loadAppRoutes,
} = require('./check-api-coverage');

const OPENAPI_FILE = path.resolve(__dirname, '../docs/openapi.json');

// '/users/:id/role' → '/users/{id}/role'
function appRouteToOpenApiPath(routePath) {
  return routePath.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function checkOpenApiSpec(routes, spec) {
  const paths = spec && spec.paths ? spec.paths : {};
  return routes.map((route) => {
    const operations = paths[appRouteToOpenApiPath(route.path)];
    const described = Boolean(operations && operations[route.method.toLowerCase()]);
    return { ...route, openApiPath: appRouteToOpenApiPath(route.path), described };
  });
}

function writeLine(text) {
  process.stdout.write(`${text}\n`);
}

function printOpenApiTable(coverage) {
  const describedCount = coverage.filter((entry) => entry.described).length;
  const routeWidth = Math.max('МАРШРУТ'.length, ...coverage.map((entry) => `${entry.method} ${entry.path}`.length));
  const header = `${'МАРШРУТ'.padEnd(routeWidth)} | ОПИСАН В OPENAPI`;
  writeLine(header);
  writeLine('-'.repeat(header.length));
  for (const entry of coverage) {
    const label = `${entry.method} ${entry.path}`.padEnd(routeWidth);
    writeLine(`${label} | ${entry.described ? 'да' : 'НЕТ'}`);
  }
  writeLine('-'.repeat(header.length));
  writeLine(`Итого: ${describedCount} из ${coverage.length} маршрутов описаны в docs/openapi.json`);
}

function main() {
  const reportOnly = process.argv.includes('--report');
  const spec = require(OPENAPI_FILE);
  const coverage = checkOpenApiSpec(loadAppRoutes(), spec);
  printOpenApiTable(coverage);
  const missing = coverage.filter((entry) => !entry.described);
  if (missing.length > 0 && !reportOnly) {
    process.stderr.write(`Неописанные маршруты (${missing.length}): запустите npm run report:openapi\n`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = { appRouteToOpenApiPath, checkOpenApiSpec };
