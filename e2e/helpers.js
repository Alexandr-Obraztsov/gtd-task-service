// Помощники сквозных тестов: уникальные данные, учётные записи из SEED_*,
// регистрация и вход через API, вход через интерфейс, создание задач,
// контекстов и проектов на сервере минуя интерфейс, ожидание срабатывания
// планировщика (уведомления, письма в mail.log).
//
// TTL access-токена на стенде короткий (E2E_ACCESS_TTL_SECONDS), поэтому
// API-помощники принимают вместо токена объект учётной записи { email,
// password } и каждый раз входят заново: переданный строкой старый токен
// мог уже истечь.
const fs = require('node:fs');
const path = require('node:path');
const { expect } = require('@playwright/test');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '..', '.env'), quiet: true });

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3101';
// Пароль для тестовых пользователей: 8–72 символа, буква, цифра, спецсимвол.
const TEST_PASSWORD = 'E2e#Pass123';

// Учётные записи стенда, созданные scripts/e2e-prepare.js из SEED_* (.env).
function seededAccounts() {
  return {
    admin: { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD },
    moderator: { email: process.env.SEED_MODERATOR_EMAIL, password: process.env.SEED_MODERATOR_PASSWORD },
    user: { email: process.env.SEED_USER_EMAIL, password: process.env.SEED_USER_PASSWORD },
  };
}

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

function uniqueEmail(prefix) {
  return `e2e-${prefix}-${uniqueSuffix()}@gtd.test`;
}

function uniqueTitle(prefix) {
  return `${prefix} ${uniqueSuffix()}`;
}

// Имя контекста: сервер требует «@» и только буквы, цифры, _ и - (без пробелов).
function uniqueContextName(prefix) {
  return `@${prefix}-${uniqueSuffix()}`;
}

// Дата в ISO: seconds смещение от текущего момента (может быть отрицательным).
function isoAt(offsetSeconds) {
  return new Date(Date.now() + offsetSeconds * 1000).toISOString();
}

async function expectStatus(response, expected, action) {
  if (response.status() !== expected) {
    const body = await response.text();
    throw new Error(`${action}: ожидался код ${expected}, получен ${response.status()} — ${body}`);
  }
  return response;
}

async function registerViaApi(request, credentials) {
  const response = await request.post(`${API_URL}/auth/register`, { data: credentials });
  await expectStatus(response, 201, `Регистрация ${credentials.email}`);
  return response.json();
}

async function loginViaApi(request, credentials) {
  const response = await request.post(`${API_URL}/auth/login`, { data: credentials });
  await expectStatus(response, 200, `Вход ${credentials.email}`);
  return response.json();
}

// Токен для API-запроса: строка используется как есть (свежий токен),
// учётная запись { email, password } — вход заново.
async function resolveToken(request, tokenOrUser) {
  if (typeof tokenOrUser === 'string') {
    return tokenOrUser;
  }
  const credentials = { email: tokenOrUser.email, password: tokenOrUser.password };
  const session = await loginViaApi(request, credentials);
  return session.accessToken;
}

async function authorizedGet(request, tokenOrUser, urlPath, action = 'GET') {
  const accessToken = await resolveToken(request, tokenOrUser);
  const response = await request.get(`${API_URL}${urlPath}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await expectStatus(response, 200, `${action} ${urlPath}`);
  return response.json();
}

// Новый пользователь для сценария: регистрация + вход (токен для API-запросов).
async function createTestUser(request, prefix) {
  const credentials = { email: uniqueEmail(prefix), password: TEST_PASSWORD };
  await registerViaApi(request, credentials);
  const session = await loginViaApi(request, credentials);
  return { ...credentials, accessToken: session.accessToken, user: session.user };
}

async function createTaskViaApi(request, tokenOrUser, overrides = {}) {
  const accessToken = await resolveToken(request, tokenOrUser);
  const response = await request.post(`${API_URL}/tasks`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { title: uniqueTitle('Задача'), ...overrides },
  });
  await expectStatus(response, 201, 'Создание задачи');
  return response.json();
}

async function updateTaskViaApi(request, tokenOrUser, taskId, patch) {
  const accessToken = await resolveToken(request, tokenOrUser);
  const response = await request.patch(`${API_URL}/tasks/${taskId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: patch,
  });
  await expectStatus(response, 200, `Изменение задачи ${taskId}`);
  return response.json();
}

async function createContextViaApi(request, tokenOrUser, overrides = {}) {
  const accessToken = await resolveToken(request, tokenOrUser);
  const response = await request.post(`${API_URL}/contexts`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { name: uniqueContextName('Контекст'), ...overrides },
  });
  await expectStatus(response, 201, 'Создание контекста');
  return response.json();
}

async function createProjectViaApi(request, tokenOrUser, overrides = {}) {
  const accessToken = await resolveToken(request, tokenOrUser);
  const response = await request.post(`${API_URL}/projects`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { name: uniqueTitle('Проект'), ...overrides },
  });
  await expectStatus(response, 201, 'Создание проекта');
  return response.json();
}

async function listTasksViaApi(request, tokenOrUser, query = '') {
  return authorizedGet(request, tokenOrUser, `/tasks${query}`, 'Список задач');
}

async function getTaskViaApi(request, tokenOrUser, taskId) {
  return authorizedGet(request, tokenOrUser, `/tasks/${taskId}`, 'Задача');
}

// GET /auth/me отдаёт { user } — помощник возвращает самого пользователя.
async function getMeViaApi(request, tokenOrUser) {
  const page = await authorizedGet(request, tokenOrUser, '/auth/me', 'Текущий пользователь');
  return page.user;
}

async function listUsersViaApi(request, tokenOrUser, query = '') {
  return authorizedGet(request, tokenOrUser, `/users${query}`, 'Список пользователей');
}

// Повторяет действие, пока оно не даст true или не выйдет время.
async function pollUntil(action, { timeoutMs = 10000, intervalMs = 300 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      if (await action()) {
        return true;
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  if (lastError) {
    throw lastError;
  }
  return false;
}

// Уведомление планировщика по задаче: опрашивает GET /notifications, пока не
// появится запись с нужным названием (REMINDER_POLL_SECONDS=1 на стенде).
async function waitForNotification(request, tokenOrUser, { title, type }, options = {}) {
  return pollUntil(async () => {
    const accessToken = await resolveToken(request, tokenOrUser);
    const response = await request.get(`${API_URL}/notifications?limit=50`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    await expectStatus(response, 200, 'Список уведомлений');
    const page = await response.json();
    return page.items.some((item) => item.title === title && (type === undefined || item.type === type));
  }, { timeoutMs: 10000, ...options });
}

// --- mail.log (REMINDER_MAIL_TRANSPORT=log на стенде) ---

function mailLogPath() {
  return path.join(process.env.E2E_LOG_DIR, 'mail.log');
}

// Разбирает mail.log на записи: блоки разделены строкой «---», внутри —
// строка [дата], «To:», «Subject:» и текст письма.
function mailEntries() {
  const logFile = mailLogPath();
  if (!fs.existsSync(logFile)) {
    return [];
  }
  return fs
    .readFileSync(logFile, 'utf8')
    .split(/^---$/m)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => ({
      timestamp: (block.match(/^\[(.+)\]/m) || [])[1] ?? '',
      to: (block.match(/^To: (.+)$/m) || [])[1] ?? '',
      subject: (block.match(/^Subject: (.+)$/m) || [])[1] ?? '',
      text: block,
    }));
}

function countMailTo(email) {
  return mailEntries().filter((entry) => entry.to === email).length;
}

// Ждёт, пока писем адресату станет не меньше minCount (планировщик пишет
// письмо сразу после фиксации уведомления).
function waitForMailTo(email, minCount, options = {}) {
  return pollUntil(() => countMailTo(email) >= minCount, { timeoutMs: 10000, ...options });
}

// Вход через интерфейс: со страницы входа до списка задач.
async function loginViaUi(page, email, password) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/tasks$/);
}

module.exports = {
  API_URL,
  TEST_PASSWORD,
  seededAccounts,
  uniqueEmail,
  uniqueTitle,
  uniqueContextName,
  isoAt,
  registerViaApi,
  loginViaApi,
  createTestUser,
  createTaskViaApi,
  updateTaskViaApi,
  createContextViaApi,
  createProjectViaApi,
  listTasksViaApi,
  getTaskViaApi,
  getMeViaApi,
  listUsersViaApi,
  pollUntil,
  waitForNotification,
  mailLogPath,
  mailEntries,
  countMailTo,
  waitForMailTo,
  loginViaUi,
};
