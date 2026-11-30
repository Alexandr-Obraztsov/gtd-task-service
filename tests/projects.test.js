const request = require('supertest');
const createApp = require('../src/app');
const { Task, Project } = require('../src/models');
const {
  prepareDatabase,
  cleanupDatabase,
  closeDatabase,
  createUser,
  createProject,
  createTask,
  authHeader,
} = require('./helpers/db');
const { ROLES } = require('../src/utils/roles');

// Маршрут | случаи (код ответа) | названия тестов
// GET /projects | 200 (свои для user, все для moderator/admin, фильтр ownerId, фильтр status, пагинация, сортировка, stats у каждого элемента), 401, 400 (неверный limit, неверный status) | «user видит только свои проекты…», «moderator и admin видят все проекты…», «фильтр ownerId…», «фильтр status…», «пагинация…», «сортировка…», «GET /projects: без токена 401», «GET /projects: неверный limit…», «GET /projects: неверный status…»
// GET /projects | 403 (user запрашивает чужой ownerId) | «фильтр ownerId: user с чужим ownerId получает 403 FOREIGN_RESOURCE»
// POST /projects | 201 (проект с stats нулями), 401, 400 (пустое имя, имя длиннее 100, неизвестное поле, неверный статус, description длиннее 1000) | «POST создаёт проект и отдаёт stats нулями», «POST /projects: без токена 401», «POST: пустое имя…», «POST: имя длиннее 100…», «POST: неизвестное поле…», «POST: неверный статус…», «POST: description длиннее 1000…»
// GET /projects/:id | 200 (владелец, moderator, admin), 401, 403 FOREIGN_RESOURCE (чужой для user), 404, 400 (неверный id) | «владелец получает проект со stats», «moderator читает чужой проект», «GET: чужой проект для user даёт 403», «GET: несуществующий проект даёт 404», «GET: неверный id даёт 400», «GET /projects/:id: без токена 401»
// PATCH /projects/:id | 200 (владелец; только владелец), 401, 403 FOREIGN_RESOURCE (чужой для user и moderator), 404, 400 (пустое тело, неизвестное поле) | «PATCH обновляет поля проекта», «PATCH /projects/:id: без токена 401», «PATCH: чужой проект для user даёт 403», «PATCH: чужой проект для moderator даёт 403», «PATCH: несуществующий проект даёт 404», «PATCH: пустое тело даёт 400», «PATCH: неизвестное поле даёт 400»
// PATCH /projects/:id | 200 (completedAt при переходах в done и из done) | «переход в done ставит completedAt», «выход из done обнуляет completedAt», «повторный PATCH в done сохраняет completedAt»
// DELETE /projects/:id | 204 (владелец, admin), 401, 403 FOREIGN_RESOURCE (чужой для user и moderator), 404, 400 (неверный id) | «DELETE удаляет проект владельца», «DELETE: admin удаляет чужой проект», «DELETE /projects/:id: без токена 401», «DELETE: чужой проект для user даёт 403», «DELETE: чужой проект для moderator даёт 403», «DELETE: несуществующий проект даёт 404», «DELETE: неверный id даёт 400»
// DELETE /projects/:id | 204 (после удаления у задач projectId = null) | «после удаления проекта у задач projectId становится null»
// GET /projects/:id и GET /projects | 200 (корректность stats: total, done, active, nextActionId) | «stats считает total, done, active и первую next-задачу», «nextActionId: next-задача с dueDate идёт раньше задач без dueDate», «у проекта без задач stats нулями в списке»

const app = createApp();

beforeAll(prepareDatabase);
afterAll(async () => {
  await cleanupDatabase();
  await closeDatabase();
});

async function login(role) {
  const user = await createUser(role);
  const response = await request(app).post('/auth/login').send({ email: user.email, password: user.password });
  expect(response.status).toBe(200);
  return { user, token: response.body.accessToken };
}

function expectForeignResource(response) {
  expect(response.status).toBe(403);
  expect(response.body.error.code).toBe('FOREIGN_RESOURCE');
}

describe('GET /projects — доступ и выборка', () => {
  test('user видит только свои проекты, каждый со stats', async () => {
    const { user, token } = await login(ROLES.USER);
    const own = await createProject(user.id);
    const stranger = await createUser(ROLES.USER);
    await createProject(stranger.id);

    const response = await request(app).get('/projects').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(own.id);
    expect(response.body.items[0].ownerId).toBe(user.id);
    expect(response.body.items[0].stats).toEqual({ total: 0, done: 0, active: 0, nextActionId: null, nextActionTitle: null });
  });

  test('moderator и admin видят все проекты', async () => {
    const owner = await createUser(ROLES.USER);
    await createProject(owner.id);
    const other = await createUser(ROLES.USER);
    await createProject(other.id);

    for (const role of [ROLES.MODERATOR, ROLES.ADMIN]) {
      const { token } = await login(role);
      const response = await request(app).get('/projects').set(authHeader(token));
      expect(response.status).toBe(200);
      expect(response.body.total).toBeGreaterThanOrEqual(2);
      const ownerIds = new Set(response.body.items.map((project) => project.ownerId));
      expect(ownerIds.has(owner.id)).toBe(true);
      expect(ownerIds.has(other.id)).toBe(true);
    }
  });

  test('фильтр ownerId отдаёт проекты указанного пользователя', async () => {
    const target = await createUser(ROLES.USER);
    const project = await createProject(target.id);
    const stranger = await createUser(ROLES.USER);
    await createProject(stranger.id);

    const { token } = await login(ROLES.MODERATOR);
    const response = await request(app).get(`/projects?ownerId=${target.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(project.id);
  });

  test('фильтр ownerId: user с чужим ownerId получает 403 FOREIGN_RESOURCE', async () => {
    const stranger = await createUser(ROLES.USER);
    const { token } = await login(ROLES.USER);

    const response = await request(app).get(`/projects?ownerId=${stranger.id}`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('фильтр status отдаёт только проекты этого статуса', async () => {
    const { user, token } = await login(ROLES.USER);
    const someday = await createProject(user.id, { status: 'someday' });
    await createProject(user.id, { status: 'active' });

    const response = await request(app).get('/projects?status=someday').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(someday.id);
    expect(response.body.items[0].status).toBe('someday');
  });

  test('пагинация: limit и offset режут отсортированный список, total полный', async () => {
    const { user, token } = await login(ROLES.USER);
    await createProject(user.id, { name: 'Пагинация-А' });
    const second = await createProject(user.id, { name: 'Пагинация-Б' });
    const third = await createProject(user.id, { name: 'Пагинация-В' });

    const response = await request(app).get('/projects?limit=2&offset=1').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(3);
    expect(response.body.limit).toBe(2);
    expect(response.body.offset).toBe(1);
    expect(response.body.items.map((project) => project.id)).toEqual([second.id, third.id]);
  });

  test('сортировка: name ASC, при равных именах id ASC', async () => {
    const { user, token } = await login(ROLES.USER);
    const early = await createProject(user.id, { name: 'Сортировка-Один' });
    const late = await createProject(user.id, { name: 'Сортировка-Один' });
    await createProject(user.id, { name: 'Сортировка-Два' });

    const response = await request(app).get('/projects?limit=100').set(authHeader(token));

    expect(response.status).toBe(200);
    const own = response.body.items.filter((project) => project.ownerId === user.id);
    expect(own.map((project) => project.name)).toEqual([
      'Сортировка-Два',
      'Сортировка-Один',
      'Сортировка-Один',
    ]);
    const sameName = own.filter((project) => project.name === 'Сортировка-Один');
    expect(sameName.map((project) => project.id)).toEqual([early.id, late.id]);
  });

  test('GET /projects: без токена 401', async () => {
    const response = await request(app).get('/projects');
    expect(response.status).toBe(401);
  });

  test('GET /projects: неверный limit даёт 400 VALIDATION_ERROR', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/projects?limit=0').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('GET /projects: неверный status даёт 400 VALIDATION_ERROR', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/projects?status=archived').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /projects — создание и валидация', () => {
  test('POST создаёт проект и отдаёт stats нулями', async () => {
    const { user, token } = await login(ROLES.USER);

    const response = await request(app)
      .post('/projects')
      .set(authHeader(token))
      .send({ name: 'Новый проект', description: 'Описание проекта' });

    expect(response.status).toBe(201);
    expect(response.body.id).toBeDefined();
    expect(response.body.ownerId).toBe(user.id);
    expect(response.body.name).toBe('Новый проект');
    expect(response.body.description).toBe('Описание проекта');
    expect(response.body.status).toBe('active');
    expect(response.body.completedAt).toBeNull();
    expect(response.body.stats).toEqual({ total: 0, done: 0, active: 0, nextActionId: null, nextActionTitle: null });
  });

  test('POST /projects: без токена 401', async () => {
    const response = await request(app).post('/projects').send({ name: 'Проект без токена' });
    expect(response.status).toBe(401);
  });

  test.each(['', '   '])('POST: пустое имя (%s) даёт 400 VALIDATION_ERROR', async (name) => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).post('/projects').set(authHeader(token)).send({ name });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('name');
  });

  test('POST: имя длиннее 100 символов даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app)
      .post('/projects')
      .set(authHeader(token))
      .send({ name: 'П'.repeat(101) });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('name');
  });

  test('POST: неизвестное поле даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app)
      .post('/projects')
      .set(authHeader(token))
      .send({ name: 'Проект', ownerId: 999999999 });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('ownerId');
  });

  test('POST: неверный статус даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app)
      .post('/projects')
      .set(authHeader(token))
      .send({ name: 'Проект', status: 'archived' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('status');
  });

  test('POST: description длиннее 1000 символов даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app)
      .post('/projects')
      .set(authHeader(token))
      .send({ name: 'Проект', description: 'Д'.repeat(1001) });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('description');
  });
});

describe('GET /projects/:id', () => {
  test('владелец получает проект со stats', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);

    const response = await request(app).get(`/projects/${project.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(project.id);
    expect(response.body.stats).toEqual({ total: 0, done: 0, active: 0, nextActionId: null, nextActionTitle: null });
  });

  test('moderator читает чужой проект', async () => {
    const owner = await createUser(ROLES.USER);
    const project = await createProject(owner.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).get(`/projects/${project.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(project.id);
  });

  test('GET: чужой проект для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const project = await createProject(owner.id);
    const { token } = await login(ROLES.USER);

    const response = await request(app).get(`/projects/${project.id}`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('GET: несуществующий проект даёт 404 NOT_FOUND', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/projects/999999999').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('GET: неверный id даёт 400 VALIDATION_ERROR', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/projects/abc').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('GET /projects/:id: без токена 401', async () => {
    const response = await request(app).get('/projects/1');
    expect(response.status).toBe(401);
  });
});

describe('PATCH /projects/:id', () => {
  test('PATCH обновляет поля проекта и отдаёт stats', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id, { description: 'Старое описание' });

    const response = await request(app)
      .patch(`/projects/${project.id}`)
      .set(authHeader(token))
      .send({ name: 'Переименованный проект', description: 'Новое описание', status: 'someday' });

    expect(response.status).toBe(200);
    expect(response.body.name).toBe('Переименованный проект');
    expect(response.body.description).toBe('Новое описание');
    expect(response.body.status).toBe('someday');
    expect(response.body.stats).toEqual({ total: 0, done: 0, active: 0, nextActionId: null, nextActionTitle: null });

    const stored = await Project.findByPk(project.id);
    expect(stored.name).toBe('Переименованный проект');
    expect(stored.ownerId).toBe(user.id);
  });

  test('переход в done ставит completedAt', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);
    const response = await request(app)
      .patch(`/projects/${project.id}`)
      .set(authHeader(token))
      .send({ status: 'done' });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('done');
    expect(response.body.completedAt).not.toBeNull();
  });

  test('выход из done обнуляет completedAt', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id, { status: 'done', completedAt: new Date('2030-01-01T00:00:00.000Z') });

    const response = await request(app)
      .patch(`/projects/${project.id}`)
      .set(authHeader(token))
      .send({ status: 'active' });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('active');
    expect(response.body.completedAt).toBeNull();
  });

  test('повторный PATCH в done сохраняет completedAt без изменений', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);

    const first = await request(app)
      .patch(`/projects/${project.id}`)
      .set(authHeader(token))
      .send({ status: 'done' });
    expect(first.status).toBe(200);
    const completedAt = first.body.completedAt;
    expect(completedAt).not.toBeNull();

    const second = await request(app)
      .patch(`/projects/${project.id}`)
      .set(authHeader(token))
      .send({ name: 'Проект остаётся готовым' });

    expect(second.status).toBe(200);
    expect(second.body.status).toBe('done');
    expect(second.body.completedAt).toBe(completedAt);
  });

  test('PATCH: чужой проект для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const project = await createProject(owner.id);
    const { token } = await login(ROLES.USER);

    const response = await request(app)
      .patch(`/projects/${project.id}`)
      .set(authHeader(token))
      .send({ name: 'Чужой проект' });

    expectForeignResource(response);
  });

  test('PATCH: чужой проект для moderator даёт 403 FOREIGN_RESOURCE (только владелец)', async () => {
    const owner = await createUser(ROLES.USER);
    const project = await createProject(owner.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app)
      .patch(`/projects/${project.id}`)
      .set(authHeader(token))
      .send({ name: 'Проект модератора' });

    expectForeignResource(response);
  });

  test('PATCH: несуществующий проект даёт 404 NOT_FOUND', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app)
      .patch('/projects/999999999')
      .set(authHeader(token))
      .send({ name: 'Проект' });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('PATCH: пустое тело даёт 400 VALIDATION_ERROR', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);

    const response = await request(app).patch(`/projects/${project.id}`).set(authHeader(token)).send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('PATCH: неизвестное поле даёт 400', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);

    const response = await request(app)
      .patch(`/projects/${project.id}`)
      .set(authHeader(token))
      .send({ completedAt: '2030-01-01T00:00:00.000Z' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('completedAt');
  });

  test('PATCH /projects/:id: без токена 401', async () => {
    const response = await request(app).patch('/projects/1').send({ name: 'Проект' });
    expect(response.status).toBe(401);
  });
});

describe('DELETE /projects/:id', () => {
  test('DELETE удаляет проект владельца', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);

    const response = await request(app).delete(`/projects/${project.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    expect(await Project.findByPk(project.id)).toBeNull();

    const again = await request(app).get(`/projects/${project.id}`).set(authHeader(token));
    expect(again.status).toBe(404);
  });

  test('DELETE: admin удаляет чужой проект', async () => {
    const owner = await createUser(ROLES.USER);
    const project = await createProject(owner.id);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app).delete(`/projects/${project.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    expect(await Project.findByPk(project.id)).toBeNull();
  });

  test('DELETE: чужой проект для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const project = await createProject(owner.id);
    const { token } = await login(ROLES.USER);

    const response = await request(app).delete(`/projects/${project.id}`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('DELETE: чужой проект для moderator даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const project = await createProject(owner.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).delete(`/projects/${project.id}`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('DELETE: несуществующий проект даёт 404 NOT_FOUND', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).delete('/projects/999999999').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('DELETE: неверный id даёт 400 VALIDATION_ERROR', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).delete('/projects/abc').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('DELETE /projects/:id: без токена 401', async () => {
    const response = await request(app).delete('/projects/1');
    expect(response.status).toBe(401);
  });

  test('после удаления проекта у задач projectId становится null', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);
    const withProject = await createTask(user.id, { projectId: project.id });
    const other = await createProject(user.id);
    const otherTask = await createTask(user.id, { projectId: other.id });

    const response = await request(app).delete(`/projects/${project.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    const reloaded = await Task.findByPk(withProject.id);
    expect(reloaded.projectId).toBeNull();
    const untouched = await Task.findByPk(otherTask.id);
    expect(untouched.projectId).toBe(other.id);
  });
});

describe('stats проектов', () => {
  test('stats считает total, done, active и первую next-задачу', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);
    await createTask(user.id, { projectId: project.id, status: 'done' });
    await createTask(user.id, { projectId: project.id, status: 'inbox' });
    const laterNext = await createTask(user.id, {
      projectId: project.id,
      status: 'next',
      dueDate: '2030-06-01T00:00:00.000Z',
    });
    const earlierNext = await createTask(user.id, {
      projectId: project.id,
      status: 'next',
      dueDate: '2030-05-01T00:00:00.000Z',
    });

    const response = await request(app).get(`/projects/${project.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.stats).toEqual({
      total: 4,
      done: 1,
      active: 3,
      nextActionId: earlierNext.id,
      nextActionTitle: earlierNext.title,
    });
    expect(laterNext.id).not.toBe(earlierNext.id);
  });

  test('nextActionId: next-задача с dueDate идёт раньше задач без dueDate', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);
    const withDue = await createTask(user.id, {
      projectId: project.id,
      status: 'next',
      dueDate: '2030-06-01T00:00:00.000Z',
    });
    await createTask(user.id, { projectId: project.id, status: 'next' });
    await createTask(user.id, { projectId: project.id, status: 'next' });

    const response = await request(app).get(`/projects/${project.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.stats.nextActionId).toBe(withDue.id);
    expect(response.body.stats.nextActionTitle).toBe(withDue.title);
    expect(response.body.stats.total).toBe(3);
    expect(response.body.stats.done).toBe(0);
    expect(response.body.stats.active).toBe(3);
  });

  test('у проекта без задач stats нулями в списке', async () => {
    const { user, token } = await login(ROLES.USER);
    const project = await createProject(user.id);

    const response = await request(app).get('/projects').set(authHeader(token));

    expect(response.status).toBe(200);
    const item = response.body.items.find((entry) => entry.id === project.id);
    expect(item.stats).toEqual({ total: 0, done: 0, active: 0, nextActionId: null, nextActionTitle: null });
  });
});
