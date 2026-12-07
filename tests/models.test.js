const { User, Notification } = require('../src/models');
const {
  prepareDatabase,
  cleanupDatabase,
  closeDatabase,
  createUser,
  createTask,
  createProject,
} = require('./helpers/db');

// Проверки модели (уровень БД, без HTTP): уникальный индекс уведомлений,
// ON DELETE SET NULL для задач и уведомлений, представления toJSON.

beforeAll(prepareDatabase);
afterAll(async () => {
  await cleanupDatabase();
  await closeDatabase();
});

describe('Notification: уникальный индекс (taskId, type, fireFor)', () => {
  test('повторное уведомление с той же тройкой отклоняется ошибкой уникальности', async () => {
    const user = await createUser();
    const task = await createTask(user.id);
    const fireFor = new Date('2030-05-01T10:00:00.000Z');
    const attributes = {
      ownerId: user.id,
      taskId: task.id,
      type: 'reminder',
      title: task.title,
      message: `Напоминание: ${task.title}`,
      fireFor,
    };

    await Notification.create(attributes);
    await expect(Notification.create(attributes)).rejects.toHaveProperty('name', 'SequelizeUniqueConstraintError');
  });

  test('тот же taskId и type с другой fireFor разрешён', async () => {
    const user = await createUser();
    const task = await createTask(user.id);

    const first = await Notification.create({
      ownerId: user.id,
      taskId: task.id,
      type: 'due',
      title: task.title,
      message: `Наступил срок: ${task.title}`,
      fireFor: new Date('2030-06-01T09:00:00.000Z'),
    });
    const second = await Notification.create({
      ownerId: user.id,
      taskId: task.id,
      type: 'due',
      title: task.title,
      message: `Наступил срок: ${task.title}`,
      fireFor: new Date('2030-06-02T09:00:00.000Z'),
    });

    expect(first.id).not.toBe(second.id);
  });
});

describe('Project 1—N Task: ON DELETE SET NULL', () => {
  test('после удаления проекта projectId задач становится null', async () => {
    const user = await createUser();
    const project = await createProject(user.id);
    const task = await createTask(user.id, { projectId: project.id });
    expect(task.projectId).toBe(project.id);

    await project.destroy();
    await task.reload();

    expect(task.projectId).toBeNull();
  });
});

describe('Task 1—N Notification: ON DELETE SET NULL', () => {
  test('после удаления задачи уведомление остаётся с taskId = null', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { title: 'Сдать курсовую' });
    const notification = await Notification.create({
      ownerId: user.id,
      taskId: task.id,
      type: 'due',
      title: task.title,
      message: `Наступил срок: ${task.title}`,
      fireFor: new Date('2030-06-01T09:00:00.000Z'),
    });

    await task.destroy();
    await notification.reload();

    expect(notification.taskId).toBeNull();
    expect(notification.ownerId).toBe(user.id);
    expect(notification.title).toBe('Сдать курсовую');
    expect(notification.message).toBe('Наступил срок: Сдать курсовую');
  });
});

describe('Представления toJSON', () => {
  test('Project.toJSON отдаёт ровно контрактные поля', async () => {
    const user = await createUser();
    const project = await createProject(user.id, { description: 'Описание' });

    const keys = Object.keys(project.toJSON()).sort();
    expect(keys).toEqual(
      ['id', 'ownerId', 'name', 'description', 'status', 'completedAt', 'createdAt', 'updatedAt'].sort(),
    );
    expect(project.toJSON().status).toBe('active');
    expect(project.toJSON().description).toBe('Описание');
    expect(project.toJSON().completedAt).toBeNull();
  });

  test('User.toJSON включает emailNotifications со значением по умолчанию true', async () => {
    const user = await createUser();
    const stored = await User.findByPk(user.id);

    const json = stored.toJSON();
    expect(json.emailNotifications).toBe(true);
    expect(json).not.toHaveProperty('passwordHash');
  });

  test('Task.toJSON включает новые поля', async () => {
    const user = await createUser();
    const project = await createProject(user.id);
    const task = await createTask(user.id, { projectId: project.id, waitingFor: 'Ответ Иванова' });

    const json = task.toJSON();
    for (const field of ['projectId', 'waitingFor', 'completedAt', 'previousStatus', 'remindedAt', 'dueRemindedAt']) {
      expect(json).toHaveProperty(field);
    }
    expect(json.projectId).toBe(project.id);
    expect(json.waitingFor).toBe('Ответ Иванова');
    expect(json.completedAt).toBeNull();
  });

  test('Task.toJSON: previousStatus принимает только значения статусов', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { previousStatus: 'waiting' });
    expect(task.previousStatus).toBe('waiting');

    await expect(
      createTask(user.id, { previousStatus: 'несуществующий-статус' }),
    ).rejects.toThrow();
  });
});
