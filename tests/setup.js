// Тестовое окружение: значения ниже — только для тестов, к реальным сервисам отношения не имеют.
// База тестов изолирована: TEST_DATABASE_URL (по умолчанию — из контракта C3);
// база создаётся автоматически, если её нет (tests/helpers/db.js → ensureTestDatabase).
const os = require('node:os');
const path = require('node:path');

const DEFAULT_TEST_DATABASE_URL = 'postgres://gtd:gtd_dev_password@127.0.0.1:5432/gtd_test';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-access-secret-0123456789abcdef0123456789abcdef';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-fedcba9876543210fedcba9876543210';
process.env.METRICS_TOKEN = 'test-metrics-token-0123456789abcdef0123456789abcdef';
process.env.BCRYPT_ROUNDS = '4';
process.env.LOG_DIR = path.join(os.tmpdir(), 'gtd-task-service-test-logs');
process.env.LOG_LEVEL = 'error';
process.env.TRUST_PROXY = '0';
process.env.RATE_LIMIT_MAX = '1000';
process.env.AUTH_RATE_LIMIT_MAX = '50';
process.env.SENTRY_DSN = '';
process.env.LOGTAIL_SOURCE_TOKEN = '';
process.env.LOKI_URL = '';

// Планировщик напоминаний и почта в тестах выключены (контракт C3).
process.env.REMINDER_SCHEDULER = 'false';
process.env.REMINDER_MAIL_TRANSPORT = 'none';
process.env.SMTP_HOST = '';

process.env.TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || DEFAULT_TEST_DATABASE_URL;
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
