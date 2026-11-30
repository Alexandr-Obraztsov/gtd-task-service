// Помощники сквозных тестов: уникальные данные, учётные записи из SEED_*,
// регистрация и вход через API, вход через интерфейс, создание задач
// на сервере минуя интерфейс.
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

// Новый пользователь для сценария: регистрация + вход (токен для API-запросов).
async function createTestUser(request, prefix) {
  const credentials = { email: uniqueEmail(prefix), password: TEST_PASSWORD };
  await registerViaApi(request, credentials);
  const session = await loginViaApi(request, credentials);
  return { ...credentials, accessToken: session.accessToken, user: session.user };
}

async function createTaskViaApi(request, accessToken, overrides = {}) {
  const response = await request.post(`${API_URL}/tasks`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { title: uniqueTitle('Задача'), ...overrides },
  });
  await expectStatus(response, 201, 'Создание задачи');
  return response.json();
}

async function updateTaskViaApi(request, accessToken, taskId, patch) {
  const response = await request.patch(`${API_URL}/tasks/${taskId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: patch,
  });
  await expectStatus(response, 200, `Изменение задачи ${taskId}`);
  return response.json();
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
  registerViaApi,
  loginViaApi,
  createTestUser,
  createTaskViaApi,
  updateTaskViaApi,
  loginViaUi,
};
