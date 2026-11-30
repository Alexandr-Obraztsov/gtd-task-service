const { Client } = require('pg');
const { Op } = require('sequelize');
const request = require('supertest');
const { sequelize, syncDatabase, User, Context, Task, Project, Notification } = require('../../src/models');
const { hashPassword } = require('../../src/utils/password');
const { ROLES } = require('../../src/utils/roles');

const TEST_EMAIL_SUFFIX = '@jest.gtd.test';
const TEST_PASSWORD = 'Test#Pass123';

let counter = 0;

// База тестов создаётся автоматически: подключаемся к служебной базе postgres
// на том же сервере и выполняем CREATE DATABASE; «already exists» — не ошибка.
async function ensureTestDatabase() {
  if (!process.env.TEST_DATABASE_URL) {
    throw new Error('Не задана обязательная переменная окружения TEST_DATABASE_URL');
  }
  const target = new URL(process.env.TEST_DATABASE_URL);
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
  } catch (error) {
    // 42P04 — duplicate_database: база уже создана предыдущим прогоном.
    if (error.code !== '42P04' && !/already exists/i.test(error.message)) {
      throw error;
    }
  } finally {
    await admin.end();
  }
}

async function prepareDatabase() {
  await ensureTestDatabase();
  await syncDatabase();
  // Схема очищается до пустого состояния (замечание 4в ревью): тесты не должны
  // зависеть от остатков других прогонов — пользователи, зарегистрированные
  // через API, cleanupDatabase по суффиксу @jest.gtd.test не чистит, и их
  // задачи/уведомления оставались в базе. TRUNCATE с cascade сносит связанные
  // строки, restartIdentity сбрасывает счётчики id. Прогоны Jest идут
  // последовательно (--runInBand в package.json), поэтому соседний набор
  // тестов в этот момент не работает.
  await sequelize.truncate({ cascade: true, restartIdentity: true });
}

async function createUser(role = ROLES.USER) {
  counter += 1;
  const email = `${role}-${process.pid}-${Date.now()}-${counter}${TEST_EMAIL_SUFFIX}`;
  const user = await User.create({ email, passwordHash: await hashPassword(TEST_PASSWORD), role });
  return { id: user.id, email, password: TEST_PASSWORD };
}

async function createContext(ownerId, overrides = {}) {
  counter += 1;
  return Context.create({
    ownerId,
    name: `Контекст-${process.pid}-${Date.now()}-${counter}`,
    isPublic: false,
    ...overrides,
  });
}

async function createTask(ownerId, overrides = {}) {
  counter += 1;
  return Task.create({
    ownerId,
    title: `Задача-${process.pid}-${Date.now()}-${counter}`,
    ...overrides,
  });
}

async function createProject(ownerId, overrides = {}) {
  counter += 1;
  return Project.create({
    ownerId,
    name: `Проект-${process.pid}-${Date.now()}-${counter}`,
    ...overrides,
  });
}

// Уведомления в тестах создаются только через модель: клиент POST не имеет,
// они появляются от планировщика (задача 8).
async function createNotification(ownerId, overrides = {}) {
  counter += 1;
  const title = `Уведомление-${process.pid}-${Date.now()}-${counter}`;
  return Notification.create({
    ownerId,
    type: 'reminder',
    title,
    message: `Напоминание: ${title}`,
    ...overrides,
  });
}

function authHeader(token) {
  return { Authorization: `Bearer ${token}` };
}

async function loginAs(app, role) {
  const credentials = await createUser(role);
  const response = await request(app).post('/auth/login').send({ email: credentials.email, password: credentials.password });
  if (response.status !== 200) {
    throw new Error(`Не удалось войти в тесте: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body.accessToken;
}

async function cleanupDatabase() {
  await User.destroy({ where: { email: { [Op.like]: `%${TEST_EMAIL_SUFFIX}` } } });
}

async function closeDatabase() {
  await sequelize.close();
}

module.exports = {
  ensureTestDatabase,
  prepareDatabase,
  createUser,
  createContext,
  createTask,
  createProject,
  createNotification,
  authHeader,
  loginAs,
  cleanupDatabase,
  closeDatabase,
  TEST_PASSWORD,
};
