const { Context, Notification, Project, Task, User } = require('../../src/models');
const {
  prepareDatabase,
  createUser,
  createContext,
  createTask,
  createProject,
  createNotification,
  authHeader,
  cleanupDatabase,
  closeDatabase,
  TEST_PASSWORD,
} = require('../helpers/db');

beforeAll(prepareDatabase);
afterAll(async () => {
  await cleanupDatabase();
  await closeDatabase();
});

describe('prepareDatabase', () => {
  test('повторный вызов очищает тестовую схему от данных и остатков других прогонов', async () => {
    // Данные, созданные до вызова (в этом файле и оставшиеся от предыдущих
    // прогонов — замечание 4в ревью), должны исчезнуть целиком.
    const user = await createUser();
    await createTask(user.id);
    await createContext(user.id);
    await createProject(user.id);
    await createNotification(user.id);
    expect(await User.count()).toBeGreaterThan(0);

    await prepareDatabase();

    expect(await User.count()).toBe(0);
    expect(await Task.count()).toBe(0);
    expect(await Context.count()).toBe(0);
    expect(await Project.count()).toBe(0);
    expect(await Notification.count()).toBe(0);
  });
});

describe('authHeader', () => {
  test('формирует заголовок Authorization с Bearer-токеном', () => {
    expect(authHeader('abc.def.ghi')).toEqual({ Authorization: 'Bearer abc.def.ghi' });
  });
});

describe('createUser', () => {
  test('возвращает id пользователя вместе с email и паролем', async () => {
    const user = await createUser();
    expect(Number.isInteger(user.id)).toBe(true);
    expect(user.id).toBeGreaterThan(0);
    expect(user.email).toMatch(/@jest\.gtd\.test$/);
    expect(user.password).toBe(TEST_PASSWORD);
  });
});

describe('createContext', () => {
  test('создаёт приватный контекст владельца с уникальным именем', async () => {
    const user = await createUser();
    const context = await createContext(user.id);
    expect(context.ownerId).toBe(user.id);
    expect(context.name).toBeTruthy();
    expect(context.isPublic).toBe(false);
  });

  test('overrides перекрывают значения по умолчанию', async () => {
    const user = await createUser();
    const context = await createContext(user.id, { name: 'Дом', isPublic: true });
    expect(context.name).toBe('Дом');
    expect(context.isPublic).toBe(true);
  });
});

describe('createTask', () => {
  test('создаёт задачу владельца со названием по умолчанию и переопределениями', async () => {
    const user = await createUser();
    const task = await createTask(user.id);
    expect(task.ownerId).toBe(user.id);
    expect(task.title).toBeTruthy();
    expect(task.status).toBe('inbox');

    const scheduled = await createTask(user.id, { status: 'next', notes: 'заметка' });
    expect(scheduled.status).toBe('next');
    expect(scheduled.notes).toBe('заметка');
  });
});
