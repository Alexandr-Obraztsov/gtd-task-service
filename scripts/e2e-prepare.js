// Подготовка стенда сквозных тестов (запускается конфигурацией Playwright
// до старта API и клиента, в порядке запуска webServer):
//   1. создаёт базу gtd_e2e, если её нет;
//   2. приводит схему и данные к чистому состоянию;
//   3. создаёт учётные записи из SEED_* (.env);
//   4. собирает клиент с VITE_API_URL в client/dist-e2e.
// Строка E2E_PREPARE_READY в stdout — сигнал готовности для Playwright.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Client } = require('pg');
const { QueryTypes } = require('sequelize');
const dotenv = require('dotenv');

const ROOT_DIR = path.resolve(__dirname, '..');
const CLIENT_DIR = path.join(ROOT_DIR, 'client');
const E2E_DATABASE_NAME = 'gtd_e2e';
const READY_MARKER = 'E2E_PREPARE_READY';

dotenv.config({ path: path.join(ROOT_DIR, '.env'), quiet: true });

function e2eDatabaseUrl() {
  const source = process.env.DATABASE_URL;
  if (!source) {
    throw new Error('Не задана обязательная переменная окружения DATABASE_URL');
  }
  const url = new URL(source);
  url.pathname = `/${E2E_DATABASE_NAME}`;
  return url.toString();
}

async function ensureDatabase(databaseUrl) {
  const target = new URL(databaseUrl);
  const database = decodeURIComponent(target.pathname.replace(/^\//, ''));
  const admin = new Client({
    host: target.hostname,
    port: target.port ? Number.parseInt(target.port, 10) : 5432,
    user: decodeURIComponent(target.username),
    password: decodeURIComponent(target.password),
    database: 'postgres',
  });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${database}"`);
    process.stdout.write(`создана база ${database}\n`);
  } catch (error) {
    // 42P04 — duplicate_database: база осталась от предыдущего прогона.
    if (error.code !== '42P04' && !/already exists/i.test(error.message)) {
      throw error;
    }
  } finally {
    await admin.end();
  }
}

async function resetData(sequelize) {
  const rows = await sequelize.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'sequelize_meta'",
    { type: QueryTypes.SELECT },
  );
  const names = rows.map((row) => `"${row.tablename}"`).join(', ');
  if (names) {
    await sequelize.query(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);
  }
}

// Те же учётные записи, что у scripts/seed.js: admin, moderator, user.
const SEED_ACCOUNTS = Object.freeze([
  { role: 'admin', emailVar: 'SEED_ADMIN_EMAIL', passwordVar: 'SEED_ADMIN_PASSWORD' },
  { role: 'moderator', emailVar: 'SEED_MODERATOR_EMAIL', passwordVar: 'SEED_MODERATOR_PASSWORD' },
  { role: 'user', emailVar: 'SEED_USER_EMAIL', passwordVar: 'SEED_USER_PASSWORD' },
]);

async function seedAccounts(User) {
  const { hashPassword } = require('../src/utils/password');
  for (const account of SEED_ACCOUNTS) {
    const email = (process.env[account.emailVar] || '').trim();
    const password = process.env[account.passwordVar];
    if (!email || !password) {
      throw new Error(`Не заданы переменные окружения ${account.emailVar}/${account.passwordVar}`);
    }
    const passwordHash = await hashPassword(password);
    const [user] = await User.findOrCreate({ where: { email }, defaults: { passwordHash, role: account.role } });
    await user.update({ passwordHash, role: account.role, failedAttempts: 0, lockUntil: null });
    process.stdout.write(`учётная запись готова: ${email} (${account.role})\n`);
  }
}

function buildClient(apiUrl) {
  const viteBin = path.join(CLIENT_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const result = spawnSync(process.execPath, [viteBin, 'build', '--outDir', 'dist-e2e'], {
    cwd: CLIENT_DIR,
    stdio: 'inherit',
    // NODE_ENV=production: как обычный `npm run build`, иначе dev-сборка React
    // (переменная приходит из .env подготовки стенда).
    env: { ...process.env, NODE_ENV: 'production', VITE_API_URL: apiUrl },
  });
  if (result.status !== 0) {
    throw new Error(`Сборка клиента завершилась с кодом ${result.status}`);
  }
}

async function main() {
  const databaseUrl = e2eDatabaseUrl();
  await ensureDatabase(databaseUrl);

  if (process.env.LOG_DIR) {
    fs.mkdirSync(process.env.LOG_DIR, { recursive: true });
  }

  // DATABASE_URL подменяется до загрузки моделей: схема и данные пойдут в gtd_e2e.
  process.env.DATABASE_URL = databaseUrl;
  const { sequelize, syncDatabase, User } = require('../src/models');

  await syncDatabase();
  await resetData(sequelize);
  await seedAccounts(User);

  buildClient(process.env.E2E_API_URL);

  await sequelize.close();
  process.stdout.write(`${READY_MARKER}\n`);
}

main().catch((error) => {
  process.stderr.write(`Подготовка стенда не удалась: ${error.message}\n`);
  process.exit(1);
});
