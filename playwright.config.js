// Сквозные тесты (Playwright, Chromium) по контракту C5:
//   база gtd_e2e; API на 127.0.0.1:3101 с REMINDER_POLL_SECONDS=1 и
//   REMINDER_MAIL_TRANSPORT=log; собранный клиент на 127.0.0.1:4174.
// Стенд поднимается webServer в порядке запуска: подготовка (база, сборка
// клиента) -> API (готовность по /health) -> раздача клиента (готовность по /).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { defineConfig, devices } = require('@playwright/test');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

const API_PORT = 3101;
const CLIENT_PORT = 4174;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const CLIENT_URL = `http://127.0.0.1:${CLIENT_PORT}`;

// База стенда: тот же сервер Postgres, что у разработки, но база gtd_e2e.
function e2eDatabaseUrl() {
  const source = process.env.DATABASE_URL || 'postgres://gtd:gtd_dev_password@127.0.0.1:5432/gtd';
  const url = new URL(source);
  url.pathname = '/gtd_e2e';
  return url.toString();
}

// Временный каталог журналов сервера стенда (REMINDER_MAIL_TRANSPORT=log пишет mail.log туда);
// mkdtemp даёт уникальный каталог на прогон — параллельные прогоны не делят журналы.
// Конфиг вычисляется заново в каждом воркере, поэтому каталог создаёт только процесс,
// который его ещё не унаследовал: иначе воркер перезаписал бы E2E_LOG_DIR пустым каталогом
// и не увидел бы mail.log, который сервер пишет в каталог раннера.
const E2E_LOG_DIR = process.env.E2E_LOG_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), 'gtd-e2e-logs-'));

// Значения для сценариев и скрипта подготовки. E2E_LOG_DIR открывает сценариям
// mail.log стенда (транспорт log), E2E_ACCESS_TTL_SECONDS — срок жизни
// access-токена для сценария истечения сеанса.
process.env.E2E_API_URL = API_URL;
process.env.E2E_CLIENT_URL = CLIENT_URL;
process.env.E2E_LOG_DIR = E2E_LOG_DIR;
process.env.E2E_ACCESS_TTL_SECONDS = '5';

module.exports = defineConfig({
  testDir: './e2e',
  outputDir: 'e2e/.results',
  timeout: 30000,
  expect: { timeout: 5000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: CLIENT_URL,
    viewport: { width: 1280, height: 720 },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } },
    },
  ],
  webServer: [
    {
      command: 'node scripts/e2e-prepare.js',
      wait: { stdout: /E2E_PREPARE_READY/ },
      timeout: 180000,
      stdout: 'pipe',
      env: { LOG_DIR: E2E_LOG_DIR, E2E_API_URL: API_URL },
    },
    {
      command: 'node src/server.js',
      url: `${API_URL}/health`,
      timeout: 60000,
      reuseExistingServer: !process.env.CI,
      env: {
        PORT: String(API_PORT),
        DATABASE_URL: e2eDatabaseUrl(),
        REMINDER_POLL_SECONDS: '1',
        REMINDER_MAIL_TRANSPORT: 'log',
        LOG_DIR: E2E_LOG_DIR,
        CORS_ORIGINS: CLIENT_URL,
        // Короткий access-токен: сценарий истечения сеанса не ждёт 15 минут.
        // Остальным запросам это прозрачно — клиент сам обновляет токен.
        JWT_ACCESS_TTL: `${process.env.E2E_ACCESS_TTL_SECONDS}s`,
        // Прогон делает сотни запросов к /auth с одного IP (регистрации,
        // входы помощников) — лимиты стенда подняты, чтобы сценарии не упирались
        // в 429; на продуктивную настройку лимитов это не влияет.
        RATE_LIMIT_MAX: '1000000',
        AUTH_RATE_LIMIT_MAX: '1000000',
      },
    },
    {
      command: 'node scripts/e2e-serve-client.js',
      url: CLIENT_URL,
      timeout: 60000,
      reuseExistingServer: !process.env.CI,
      env: { PORT: String(CLIENT_PORT) },
    },
  ],
});
