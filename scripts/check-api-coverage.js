// Механическая проверка покрытия API тестами: собирает маршруты приложения из
// таблицы маршрутизации Express и ищет в файлах tests/**/*.test.js вызов вида
// `.get('/tasks/12'` для каждого маршрута. Печатает таблицу
// «маршрут | покрыт | файл теста».
// Без флагов — код выхода 1, если есть непокрытые маршруты;
// с --report — всегда 0 (только отчёт).
const fs = require('node:fs');
const path = require('node:path');

const STANDARD_METHODS = Object.freeze(['get', 'post', 'put', 'patch', 'delete']);
const QUOTES = '[\'"`]';
// Сегмент пути, объявленный как :param, в вызове теста — конкретное значение.
const PARAM_SEGMENT = '[^/\'"`$]+';
const TESTS_DIR = path.resolve(__dirname, '../tests');
const TEST_PATTERN = /\.test\.js$/;

// Router.prototype.use не сохраняет объявленный путь монтирования в слое,
// поэтому на время загрузки приложения перехватываем вызовы и запоминаем,
// какой путь был передан каждому смонтированному роутеру.
function instrumentRouterMounts() {
  const Router = require('router');
  const mountedPaths = new Map();
  const originalUse = Router.prototype.use;
  Router.prototype.use = function use(handler) {
    let mountPath = '/';
    if (typeof handler !== 'function') {
      let arg = handler;
      while (Array.isArray(arg) && arg.length !== 0) {
        arg = arg[0];
      }
      if (typeof arg !== 'function') {
        mountPath = handler;
      }
    }
    for (const fn of arguments) {
      if (fn && typeof fn === 'function' && Array.isArray(fn.stack)) {
        mountedPaths.set(fn, mountPath);
      }
    }
    return originalUse.apply(this, arguments);
  };
  return {
    mountedPaths,
    restore() {
      Router.prototype.use = originalUse;
    },
  };
}

function normalizeMountPath(mountPath) {
  const value = Array.isArray(mountPath) ? mountPath[0] : mountPath;
  if (typeof value !== 'string' || value === '/' || value === '') {
    return '';
  }
  return value;
}

function joinRoutePath(prefix, routePath) {
  const base = normalizeMountPath(prefix);
  if (routePath === '/' || routePath === '') {
    return base || '/';
  }
  return base + routePath;
}

// Обходит таблицу маршрутизации рекурсивно: у слоёв с route собирает полный
// путь и методы, у смонтированных роутеров — их stack.
function collectAppRoutes(app, mountedPaths = new Map()) {
  const router = app.router || app._router;
  if (!router || !Array.isArray(router.stack)) {
    throw new Error('Не удалось получить таблицу маршрутизации Express-приложения');
  }
  const routes = [];
  const walk = (stack, prefix) => {
    for (const layer of stack) {
      if (layer.route && layer.route.path !== undefined) {
        const fullPath = joinRoutePath(prefix, layer.route.path);
        const methods = Object.keys(layer.route.methods || {}).filter((method) => method !== '_all');
        for (const method of methods) {
          routes.push({ method: method.toUpperCase(), path: fullPath });
        }
      } else if (layer.handle && Array.isArray(layer.handle.stack)) {
        walk(layer.handle.stack, joinRoutePath(prefix, mountedPaths.get(layer.handle) ?? '/'));
      }
    }
  };
  walk(router.stack, '/');
  routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  return routes;
}

// Загружает приложение без прослушивания порта и возвращает список маршрутов.
// Окружение берётся из tests/setup.js, чтобы скрипт работал и в CI (без .env).
function loadAppRoutes() {
  require('../tests/setup');
  const { mountedPaths, restore } = instrumentRouterMounts();
  try {
    const createApp = require('../src/app');
    return collectAppRoutes(createApp(), mountedPaths);
  } finally {
    restore();
  }
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Регулярное выражение вызова supertest: `.get('/tasks/12'`, где сегмент
// `:param` заменён на любое значение без `/` и кавычек.
function buildRouteCallRegExp(method, routePath) {
  const pattern = routePath
    .split('/')
    .map((segment) => (segment.startsWith(':') ? PARAM_SEGMENT : escapeRegExp(segment)))
    .join('/');
  return new RegExp(`\\.${method.toLowerCase()}\\(\\s*${QUOTES}${pattern}${QUOTES}`);
}

function loadTestSources(testsDir = TESTS_DIR) {
  const sources = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && TEST_PATTERN.test(entry.name)) {
        sources.push({ file: path.relative(path.resolve(testsDir, '..'), fullPath), text: fs.readFileSync(fullPath, 'utf8') });
      }
    }
  };
  walk(testsDir);
  sources.sort((a, b) => a.file.localeCompare(b.file));
  return sources;
}

function collectRouteCoverage(routes, sources) {
  return routes.map((route) => {
    const callRegExp = buildRouteCallRegExp(route.method, route.path);
    const match = sources.find((source) => callRegExp.test(source.text));
    return {
      ...route,
      callRegExp,
      covered: Boolean(match),
      testFile: match ? match.file : null,
    };
  });
}

function writeLine(text) {
  process.stdout.write(`${text}\n`);
}

function printCoverageTable(coverage) {
  const coveredCount = coverage.filter((entry) => entry.covered).length;
  const routeWidth = Math.max('МАРШРУТ'.length, ...coverage.map((entry) => `${entry.method} ${entry.path}`.length));
  const header = `${'МАРШРУТ'.padEnd(routeWidth)} | ПОКРЫТ | ФАЙЛ ТЕСТА`;
  writeLine(header);
  writeLine('-'.repeat(header.length));
  for (const entry of coverage) {
    const label = `${entry.method} ${entry.path}`.padEnd(routeWidth);
    const covered = entry.covered ? 'да' : 'НЕТ';
    const testFile = entry.testFile || '—';
    writeLine(`${label} | ${covered.padEnd(6)} | ${testFile}`);
  }
  writeLine('-'.repeat(header.length));
  writeLine(`Итого: ${coveredCount} из ${coverage.length} маршрутов покрыты тестами`);
}

function main() {
  const reportOnly = process.argv.includes('--report');
  const coverage = collectRouteCoverage(loadAppRoutes(), loadTestSources());
  printCoverageTable(coverage);
  const uncovered = coverage.filter((entry) => !entry.covered);
  if (uncovered.length > 0 && !reportOnly) {
    process.stderr.write(`Непокрытые маршруты (${uncovered.length}): запустите npm run report:api-coverage\n`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  STANDARD_METHODS,
  instrumentRouterMounts,
  collectAppRoutes,
  loadAppRoutes,
  buildRouteCallRegExp,
  loadTestSources,
  collectRouteCoverage,
  printCoverageTable,
};
