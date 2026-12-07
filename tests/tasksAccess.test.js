const request = require('supertest');
const createApp = require('../src/app');
const { Task } = require('../src/models');
const {
  prepareDatabase,
  cleanupDatabase,
  closeDatabase,
  createUser,
  createContext,
  createTask,
  authHeader,
} = require('./helpers/db');
const { ROLES } = require('../src/utils/roles');

// Маршрут | случаи (код ответа) | названия тестов
// GET /tasks | 200 (фильтры status, contextId, q, dueBefore; сортировка dueDate ASC NULLS LAST; ownerId для moderator; пагинация limit/offset), 401, 403 FOREIGN_RESOURCE (user с чужим ownerId), 400 (неверный status, неизвестный параметр) | «фильтр status отдаёт только задачи статуса», «фильтр contextId отдаёт только задачи контекста», «фильтр q ищет по подстроке названия без учёта регистра», «фильтр dueBefore отдаёт задачи со сроком до даты», «сортировка: задачи без dueDate идут последними (NULLS LAST)», «пагинация: limit и offset», «moderator видит все задачи, фильтр ownerId выбирает чужие», «GET /tasks: user с чужим ownerId даёт 403 FOREIGN_RESOURCE», «GET /tasks: неверный status даёт 400», «GET /tasks: неизвестный параметр даёт 400», «GET /tasks: без токена 401»
// POST /tasks | 201 (HTML в title и notes очищается санитизацией) | «POST очищает HTML в title и notes»
// POST /tasks | 404 (чужой contextId; несуществующий contextId) | «POST: чужой contextId даёт 404 NOT_FOUND», «POST: несуществующий contextId даёт 404 NOT_FOUND»
// GET /tasks/reminders/due | 200 (свои незавершённые с remindAt <= now; сортировка remindAt ASC; done и будущие и чужие исключены; пагинация), 401, 400 (неверный limit) | «reminders/due отдаёт свои наступившие напоминания по remindAt ASC», «reminders/due: выполненные, будущие и чужие задачи не попадают», «reminders/due: пагинация limit и offset», «GET /tasks/reminders/due: неверный limit даёт 400», «GET /tasks/reminders/due: без токена 401»
// GET /tasks/:id | 200 (владелец; moderator и admin читают чужую), 401, 403 FOREIGN_RESOURCE (чужая для user), 404, 400 (нечисловой id) | «владелец читает свою задачу», «moderator и admin читают чужую задачу», «GET: чужая задача для user даёт 403 FOREIGN_RESOURCE», «GET: несуществующая задача даёт 404», «GET: нечисловой id даёт 400», «GET /tasks/:id: без токена 401»
// PUT /tasks/:id | 200 (полная замена: незаданные поля сбрасываются к значениям по умолчанию), 401, 403 FOREIGN_RESOURCE (чужая для user и moderator: изменение требует admin), 404, 400 (нет title, неизвестное поле, нечисловой id) | «PUT заменяет задачу и сбрасывает незаданные поля», «PUT /tasks/:id: без токена 401», «PUT: чужая задача для user даёт 403 FOREIGN_RESOURCE», «PUT: чужая задача для moderator даёт 403 FOREIGN_RESOURCE», «PUT: несуществующая задача даёт 404», «PUT: без обязательного title даёт 400», «PUT: неизвестное поле даёт 400», «PUT: нечисловой id даёт 400»
// PATCH /tasks/:id | 200 (частичное обновление: остальные поля сохраняются), 401, 403 FOREIGN_RESOURCE (чужая для user и moderator), 404, 400 (пустое тело, неизвестное поле) | «PATCH меняет поля и сохраняет остальные», «PATCH /tasks/:id: без токена 401», «PATCH: чужая задача для user даёт 403 FOREIGN_RESOURCE», «PATCH: чужая задача для moderator даёт 403», «PATCH: несуществующая задача даёт 404», «PATCH: пустое тело даёт 400», «PATCH: неизвестное поле даёт 400»
// DELETE /tasks/:id | 204 (владелец и admin), 401, 403 FOREIGN_RESOURCE (чужая задача для user и moderator), 404, 400 (нечисловой id) | «DELETE: admin удаляет свою задачу», «DELETE: admin удаляет чужую задачу», «DELETE: владелец-user удаляет свою задачу», «DELETE: чужая задача для user даёт 403 FOREIGN_RESOURCE», «DELETE: чужая задача для moderator даёт 403 FOREIGN_RESOURCE», «DELETE: несуществующая задача даёт 404», «DELETE: нечисловой id даёт 400», «DELETE /tasks/:id: без токена 401»

const app = createApp();

beforeAll(prepareDatabase);
afterAll(async () => {
  await cleanupDatabase();
  await closeDatabase();
});

async function login(role = ROLES.USER) {
  const user = await createUser(role);
  const response = await request(app).post('/auth/login').send({ email: user.email, password: user.password });
  expect(response.status).toBe(200);
  return { user, token: response.body.accessToken };
}

function expectForeignResource(response) {
  expect(response.status).toBe(403);
  expect(response.body.error.code).toBe('FOREIGN_RESOURCE');
}

describe('GET /tasks — фильтры и сортировка', () => {
  test('фильтр status отдаёт только задачи статуса', async () => {
    const { user, token } = await login();
    const next = await createTask(user.id, { status: 'next' });
    await createTask(user.id, { status: 'inbox' });

    const response = await request(app).get('/tasks?status=next').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(next.id);
  });

  test('фильтр contextId отдаёт только задачи контекста', async () => {
    const { user, token } = await login();
    const context = await createContext(user.id);
    const other = await createContext(user.id);
    const inContext = await createTask(user.id, { contextId: context.id });
    await createTask(user.id, { contextId: other.id });

    const response = await request(app).get(`/tasks?contextId=${context.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(inContext.id);
  });

  test('фильтр q ищет по подстроке названия без учёта регистра', async () => {
    const { user, token } = await login();
    const found = await createTask(user.id, { title: 'Подготовить квартальный отчёт' });
    await createTask(user.id, { title: 'Позвонить в банк' });

    const response = await request(app).get('/tasks?q=Квартальный').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(found.id);
  });

  test('фильтр dueBefore отдаёт задачи со сроком до даты', async () => {
    const { user, token } = await login();
    const early = await createTask(user.id, { dueDate: '2030-01-10T09:00:00.000Z' });
    await createTask(user.id, { dueDate: '2030-02-10T09:00:00.000Z' });

    const response = await request(app).get('/tasks?dueBefore=2030-01-31T00:00:00.000Z').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(early.id);
  });

  test('сортировка: задачи без dueDate идут последними (NULLS LAST)', async () => {
    const { user, token } = await login();
    const late = await createTask(user.id, { dueDate: '2030-03-01T09:00:00.000Z' });
    const early = await createTask(user.id, { dueDate: '2030-01-01T09:00:00.000Z' });
    const withoutDate = await createTask(user.id);

    const response = await request(app).get('/tasks').set(authHeader(token));

    expect(response.status).toBe(200);
    const ids = response.body.items.map((item) => item.id);
    expect(ids.indexOf(early.id)).toBeLessThan(ids.indexOf(late.id));
    expect(ids.indexOf(late.id)).toBeLessThan(ids.indexOf(withoutDate.id));
  });

  test('пагинация: limit и offset', async () => {
    const { user, token } = await login();
    const tasks = [];
    for (let index = 0; index < 3; index += 1) {
      tasks.push(await createTask(user.id, { dueDate: `2030-06-0${index + 1}T09:00:00.000Z` }));
    }

    const firstPage = await request(app).get('/tasks?limit=2&offset=0').set(authHeader(token));
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.total).toBe(3);
    expect(firstPage.body.items.map((item) => item.id)).toEqual([tasks[0].id, tasks[1].id]);

    const secondPage = await request(app).get('/tasks?limit=2&offset=2').set(authHeader(token));
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.items.map((item) => item.id)).toEqual([tasks[2].id]);
  });

  test('moderator видит все задачи, фильтр ownerId выбирает чужие', async () => {
    const owner = await createUser(ROLES.USER);
    const foreign = await createTask(owner.id, { title: 'Чужая задача модератору' });
    const other = await createUser(ROLES.USER);
    await createTask(other.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).get(`/tasks?ownerId=${owner.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(foreign.id);
  });

  test('GET /tasks: user с чужим ownerId даёт 403 FOREIGN_RESOURCE', async () => {
    const stranger = await createUser(ROLES.USER);
    const { token } = await login();

    const response = await request(app).get(`/tasks?ownerId=${stranger.id}`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('GET /tasks: неверный status даёт 400', async () => {
    const { token } = await login();
    const response = await request(app).get('/tasks?status=hacked').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('status');
  });

  test('GET /tasks: неизвестный параметр даёт 400', async () => {
    const { token } = await login();
    const response = await request(app).get('/tasks?hack=1').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('GET /tasks: без токена 401', async () => {
    const response = await request(app).get('/tasks');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});

describe('POST /tasks — санитизация', () => {
  test('POST очищает HTML в title и notes', async () => {
    const { token } = await login();

    const response = await request(app)
      .post('/tasks')
      .set(authHeader(token))
      .send({
        title: '<b>Задача</b> с разметкой',
        notes: 'Текст <script>alert(1)</script> и <img src=x onerror=alert(1)>',
      });

    expect(response.status).toBe(201);
    expect(response.body.title).toBe('Задача с разметкой');
    expect(response.body.notes).not.toMatch(/script|onerror/);
    expect(response.body.notes).not.toMatch(/<\w/);
  });

  test('POST: чужой contextId даёт 404 NOT_FOUND', async () => {
    const { token } = await login();
    const stranger = await createUser();
    const foreignContext = await createContext(stranger.id);

    const response = await request(app)
      .post('/tasks')
      .set(authHeader(token))
      .send({ title: 'С чужим контекстом', contextId: foreignContext.id });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('POST: несуществующий contextId даёт 404 NOT_FOUND', async () => {
    const { token } = await login();

    const response = await request(app)
      .post('/tasks')
      .set(authHeader(token))
      .send({ title: 'С несуществующим контекстом', contextId: 999999999 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});

describe('GET /tasks/reminders/due', () => {
  test('reminders/due отдаёт свои наступившие напоминания по remindAt ASC', async () => {
    const { user, token } = await login();
    const later = await createTask(user.id, { status: 'next', remindAt: '2020-02-01T10:00:00.000Z' });
    const earlier = await createTask(user.id, { status: 'waiting', remindAt: '2020-01-01T10:00:00.000Z' });

    const response = await request(app).get('/tasks/reminders/due').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.limit).toBe(20);
    expect(response.body.offset).toBe(0);
    expect(response.body.items.map((item) => item.id)).toEqual([earlier.id, later.id]);
    expect(response.body.items[0].remindAt).toBe('2020-01-01T10:00:00.000Z');
  });

  test('reminders/due: выполненные, будущие и чужие задачи не попадают', async () => {
    const { user, token } = await login();
    await createTask(user.id, { status: 'done', remindAt: '2020-01-01T10:00:00.000Z' });
    await createTask(user.id, { status: 'next', remindAt: '2099-01-01T10:00:00.000Z' });
    const stranger = await createUser(ROLES.USER);
    await createTask(stranger.id, { status: 'next', remindAt: '2020-01-01T10:00:00.000Z' });

    const response = await request(app).get('/tasks/reminders/due').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(0);
  });

  test('reminders/due: пагинация limit и offset', async () => {
    const { user, token } = await login();
    await createTask(user.id, { remindAt: '2020-01-01T10:00:00.000Z' });
    const second = await createTask(user.id, { remindAt: '2020-01-02T10:00:00.000Z' });

    const page = await request(app).get('/tasks/reminders/due?limit=1&offset=1').set(authHeader(token));

    expect(page.status).toBe(200);
    expect(page.body.total).toBe(2);
    expect(page.body.items.map((item) => item.id)).toEqual([second.id]);
  });

  test('GET /tasks/reminders/due: неверный limit даёт 400', async () => {
    const { token } = await login();
    const response = await request(app).get('/tasks/reminders/due?limit=-1').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('GET /tasks/reminders/due: без токена 401', async () => {
    const response = await request(app).get('/tasks/reminders/due');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});

describe('GET /tasks/:id', () => {
  test('владелец читает свою задачу', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id, { title: 'Своя задача' });

    const response = await request(app).get(`/tasks/${task.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(task.id);
    expect(response.body.title).toBe('Своя задача');
    expect(response.body.ownerId).toBe(user.id);
  });

  test('moderator и admin читают чужую задачу', async () => {
    const owner = await createUser(ROLES.USER);
    const task = await createTask(owner.id);

    for (const role of [ROLES.MODERATOR, ROLES.ADMIN]) {
      const { token } = await login(role);
      const response = await request(app).get(`/tasks/${task.id}`).set(authHeader(token));
      expect(response.status).toBe(200);
      expect(response.body.id).toBe(task.id);
    }
  });

  test('GET: чужая задача для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const task = await createTask(owner.id);
    const { token } = await login();

    const response = await request(app).get(`/tasks/${task.id}`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('GET: несуществующая задача даёт 404', async () => {
    const { token } = await login();
    const response = await request(app).get('/tasks/999999999').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('GET: нечисловой id даёт 400', async () => {
    const { token } = await login();
    const response = await request(app).get('/tasks/not-a-number').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('id');
  });

  test('GET /tasks/:id: без токена 401', async () => {
    const response = await request(app).get('/tasks/1');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});

describe('PUT /tasks/:id — полная замена', () => {
  test('PUT заменяет задачу и сбрасывает незаданные поля', async () => {
    const { user, token } = await login();
    const context = await createContext(user.id);
    const task = await createTask(user.id, {
      title: 'Старое название',
      notes: 'Старые заметки',
      status: 'waiting',
      dueDate: '2030-01-01T09:00:00.000Z',
      contextId: context.id,
      waitingFor: 'Ответ Иванова',
    });

    const response = await request(app)
      .put(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ title: 'Новое название', status: 'next' });

    expect(response.status).toBe(200);
    expect(response.body.title).toBe('Новое название');
    expect(response.body.status).toBe('next');
    expect(response.body.notes).toBe('');
    expect(response.body.dueDate).toBeNull();
    expect(response.body.contextId).toBeNull();
    expect(response.body.waitingFor).toBeNull();
    const reloaded = await Task.findByPk(task.id);
    expect(reloaded.status).toBe('next');
  });

  test('PUT /tasks/:id: без токена 401', async () => {
    const response = await request(app).put('/tasks/1').send({ title: 'Аноним' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });

  test('PUT: чужая задача для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const task = await createTask(owner.id);
    const { token } = await login();

    const response = await request(app).put(`/tasks/${task.id}`).set(authHeader(token)).send({ title: 'Захват' });

    expectForeignResource(response);
  });

  test('PUT: чужая задача для moderator даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const task = await createTask(owner.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).put(`/tasks/${task.id}`).set(authHeader(token)).send({ title: 'Захват' });

    expectForeignResource(response);
  });

  test('PUT: несуществующая задача даёт 404', async () => {
    const { token } = await login();
    const response = await request(app).put('/tasks/999999999').set(authHeader(token)).send({ title: 'Новое' });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('PUT: без обязательного title даёт 400', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id, { title: 'Старое название' });

    const response = await request(app)
      .put(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ notes: 'без названия' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('title');
  });

  test('PUT: неизвестное поле даёт 400', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id);

    const response = await request(app)
      .put(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ title: task.title, ownerId: 1 });

    expect(response.status).toBe(400);
    expect(response.body.error.details.map((detail) => detail.field)).toContain('ownerId');
  });

  test('PUT: нечисловой id даёт 400', async () => {
    const { token } = await login();
    const response = await request(app).put('/tasks/not-a-number').set(authHeader(token)).send({ title: 'Новое' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('PATCH /tasks/:id — частичное обновление', () => {
  test('PATCH меняет поля и сохраняет остальные', async () => {
    const { user, token } = await login();
    const context = await createContext(user.id);
    const task = await createTask(user.id, { status: 'waiting', contextId: context.id, waitingFor: 'Ответ Иванова' });

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ notes: 'Уточнение по задаче' });

    expect(response.status).toBe(200);
    expect(response.body.notes).toBe('Уточнение по задаче');
    expect(response.body.status).toBe('waiting');
    expect(response.body.contextId).toBe(context.id);
    expect(response.body.waitingFor).toBe('Ответ Иванова');
  });

  test('PATCH /tasks/:id: без токена 401', async () => {
    const response = await request(app).patch('/tasks/1').send({ notes: 'Аноним' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });

  test('PATCH: чужая задача для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const task = await createTask(owner.id);
    const { token } = await login();

    const response = await request(app).patch(`/tasks/${task.id}`).set(authHeader(token)).send({ notes: 'Захват' });

    expectForeignResource(response);
  });

  test('PATCH: чужая задача для moderator даёт 403', async () => {
    const owner = await createUser(ROLES.USER);
    const task = await createTask(owner.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).patch(`/tasks/${task.id}`).set(authHeader(token)).send({ notes: 'Захват' });

    expectForeignResource(response);
  });

  test('PATCH: несуществующая задача даёт 404', async () => {
    const { token } = await login();
    const response = await request(app).patch('/tasks/999999999').set(authHeader(token)).send({ notes: 'Новое' });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('PATCH: пустое тело даёт 400', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id);

    const response = await request(app).patch(`/tasks/${task.id}`).set(authHeader(token)).send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('PATCH: неизвестное поле даёт 400', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id);

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ ownerId: user.id });

    expect(response.status).toBe(400);
    expect(response.body.error.details.map((detail) => detail.field)).toContain('ownerId');
  });
});

describe('DELETE /tasks/:id — владелец и admin', () => {
  test('DELETE: admin удаляет свою задачу', async () => {
    const { user, token } = await login(ROLES.ADMIN);
    const task = await createTask(user.id);

    const response = await request(app).delete(`/tasks/${task.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    expect(await Task.findByPk(task.id)).toBeNull();
  });

  test('DELETE: admin удаляет чужую задачу', async () => {
    const owner = await createUser(ROLES.USER);
    const task = await createTask(owner.id);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app).delete(`/tasks/${task.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    expect(await Task.findByPk(task.id)).toBeNull();
  });

  test('DELETE: владелец-user удаляет свою задачу', async () => {
    const { user, token } = await login(ROLES.USER);
    const task = await createTask(user.id);

    const response = await request(app).delete(`/tasks/${task.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    expect(await Task.findByPk(task.id)).toBeNull();
  });

  test('DELETE: чужая задача для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const task = await createTask(owner.id);
    const { token } = await login(ROLES.USER);

    const response = await request(app).delete(`/tasks/${task.id}`).set(authHeader(token));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FOREIGN_RESOURCE');
    expect(await Task.findByPk(task.id)).not.toBeNull();
  });

  test('DELETE: чужая задача для moderator даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const task = await createTask(owner.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).delete(`/tasks/${task.id}`).set(authHeader(token));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FOREIGN_RESOURCE');
    expect(await Task.findByPk(task.id)).not.toBeNull();
  });

  test('DELETE: несуществующая задача даёт 404', async () => {
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app).delete('/tasks/999999999').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('DELETE: нечисловой id даёт 400', async () => {
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app).delete('/tasks/not-a-number').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('DELETE /tasks/:id: без токена 401', async () => {
    const response = await request(app).delete('/tasks/1');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});
