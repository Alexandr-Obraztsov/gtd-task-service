const request = require('supertest');
const createApp = require('../src/app');
const { Task } = require('../src/models');
const {
  prepareDatabase,
  cleanupDatabase,
  closeDatabase,
  createUser,
  createTask,
  createProject,
  authHeader,
} = require('./helpers/db');

// Маршрут | случаи (код ответа) | названия тестов
// POST /tasks | 201 (projectId и waitingFor сохраняются, новые поля в ответе) | «создаёт задачу с projectId и waitingFor…», «принимает null вместо projectId и waitingFor»
// POST /tasks | 404 (чужой projectId) | «POST: чужой projectId даёт 404 NOT_FOUND»
// POST /tasks | 404 (несуществующий projectId) | «POST: несуществующий projectId даёт 404 NOT_FOUND»
// POST /tasks | 400 (служебные поля previousStatus/completedAt/remindedAt/dueRemindedAt) | «POST: служебное поле … отклоняется…»
// POST /tasks | 400 (scheduled без dueDate) | «POST: scheduled без dueDate даёт 400 с деталью dueDate»
// PATCH /tasks/:id | 200 (waitingFor) | «PATCH обновляет waitingFor»
// PATCH /tasks/:id | 404 (чужой projectId) | «PATCH: чужой projectId даёт 404 NOT_FOUND»
// PATCH /tasks/:id | 404 (несуществующий projectId) | «PATCH: несуществующий projectId даёт 404 NOT_FOUND»
// PATCH /tasks/:id | 400 (служебные поля) | «PATCH: служебное поле previousStatus отклоняется…»
// PATCH /tasks/:id | 400 (scheduled без dueDate в итоговом состоянии), 200 (с dueDate) | «PATCH: scheduled без dueDate…», «PATCH: scheduled с dueDate проходит»
// PATCH /tasks/:id | 200 (переходы в done и из done) | «переход в done ставит completedAt…», «выход из done…», «повторный вход в done…»
// PUT /tasks/:id | 200 (projectId обновляется, waitingFor сбрасывается), 400 (scheduled без dueDate) | «PUT обновляет projectId и сбрасывает waitingFor», «PUT: scheduled без dueDate…»
// PATCH /tasks/:id | 200 (сброс и сохранение remindedAt/dueRemindedAt) | «изменение remindAt сбрасывает remindedAt», «без изменения remindAt…», «изменение dueDate…», «без изменения dueDate…»
// GET /tasks | 200 (фильтр projectId; 401 без токена — tests/auth.test.js) | «фильтр projectId отдаёт только задачи проекта»

const app = createApp();

beforeAll(prepareDatabase);
afterAll(async () => {
  await cleanupDatabase();
  await closeDatabase();
});

async function login() {
  const user = await createUser();
  const response = await request(app).post('/auth/login').send({ email: user.email, password: user.password });
  expect(response.status).toBe(200);
  return { user, token: response.body.accessToken };
}

describe('Создание задачи с projectId и waitingFor', () => {
  test('создаёт задачу с projectId и waitingFor и отдаёт новые поля', async () => {
    const { user, token } = await login();
    const project = await createProject(user.id);
    const remindAt = '2030-03-01T10:00:00.000Z';

    const response = await request(app)
      .post('/tasks')
      .set(authHeader(token))
      .send({ title: 'Подготовить отчёт', projectId: project.id, waitingFor: 'Ответ Иванова', remindAt });

    expect(response.status).toBe(201);
    expect(response.body.projectId).toBe(project.id);
    expect(response.body.waitingFor).toBe('Ответ Иванова');
    expect(response.body.remindAt).toBe(remindAt);
    expect(response.body.completedAt).toBeNull();
    expect(response.body.previousStatus).toBeNull();
    expect(response.body.remindedAt).toBeNull();
    expect(response.body.dueRemindedAt).toBeNull();
  });

  test('принимает null вместо projectId и waitingFor', async () => {
    const { token } = await login();

    const response = await request(app)
      .post('/tasks')
      .set(authHeader(token))
      .send({ title: 'Без проекта', projectId: null, waitingFor: null });

    expect(response.status).toBe(201);
    expect(response.body.projectId).toBeNull();
    expect(response.body.waitingFor).toBeNull();
  });
});

describe('Проверка принадлежности projectId', () => {
  test('POST: чужой projectId даёт 404 NOT_FOUND', async () => {
    const { token } = await login();
    const stranger = await createUser();
    const foreignProject = await createProject(stranger.id);

    const response = await request(app)
      .post('/tasks')
      .set(authHeader(token))
      .send({ title: 'С чужим проектом', projectId: foreignProject.id });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test.each(['patch', 'put'])('%s: чужой projectId даёт 404 NOT_FOUND', async (method) => {
    const { user, token } = await login();
    const task = await createTask(user.id);
    const stranger = await createUser();
    const foreignProject = await createProject(stranger.id);

    const response = await request(app)[method](`/tasks/${task.id}`)
      .set(authHeader(token))
      .send(method === 'put' ? { title: task.title, projectId: foreignProject.id } : { projectId: foreignProject.id });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('POST: несуществующий projectId даёт 404 NOT_FOUND', async () => {
    const { token } = await login();

    const response = await request(app)
      .post('/tasks')
      .set(authHeader(token))
      .send({ title: 'С несуществующим проектом', projectId: 999999999 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test.each(['patch', 'put'])('%s: несуществующий projectId даёт 404 NOT_FOUND', async (method) => {
    const { user, token } = await login();
    const task = await createTask(user.id);

    const response = await request(app)[method](`/tasks/${task.id}`)
      .set(authHeader(token))
      .send(method === 'put' ? { title: task.title, projectId: 999999999 } : { projectId: 999999999 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});

describe('Служебные поля не принимаются от клиента', () => {
  test.each(['previousStatus', 'completedAt', 'remindedAt', 'dueRemindedAt'])(
    'POST: служебное поле %s отклоняется как неизвестное (400)',
    async (field) => {
      const { token } = await login();

      const response = await request(app)
        .post('/tasks')
        .set(authHeader(token))
        .send({ title: 'Служебное поле', [field]: '2030-01-01T00:00:00.000Z' });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.details.map((detail) => detail.field)).toContain(field);
    },
  );

  test.each(['previousStatus', 'completedAt', 'remindedAt', 'dueRemindedAt'])(
    'PATCH: служебное поле %s отклоняется как неизвестное (400)',
    async (field) => {
      const { user, token } = await login();
      const task = await createTask(user.id);

      const response = await request(app)
        .patch(`/tasks/${task.id}`)
        .set(authHeader(token))
        .send({ [field]: '2030-01-01T00:00:00.000Z' });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.details.map((detail) => detail.field)).toContain(field);
    },
  );
});

describe('Статус scheduled требует dueDate в итоговом состоянии', () => {
  test('POST: scheduled без dueDate даёт 400 с деталью dueDate', async () => {
    const { token } = await login();

    const response = await request(app)
      .post('/tasks')
      .set(authHeader(token))
      .send({ title: 'Запланировано без даты', status: 'scheduled' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('dueDate');
  });

  test('PUT: scheduled без dueDate даёт 400', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id, { dueDate: '2030-04-01T09:00:00.000Z' });

    const response = await request(app)
      .put(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ title: 'Замена без даты', status: 'scheduled' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('dueDate');
  });

  test('PATCH: scheduled без dueDate в итоговом состоянии даёт 400', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id);

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ status: 'scheduled' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('dueDate');
  });

  test('PATCH: scheduled с dueDate проходит', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id);

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ status: 'scheduled', dueDate: '2030-05-01T09:00:00.000Z' });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('scheduled');
  });
});

describe('Переходы в done и обратно', () => {
  test('переход в done ставит completedAt и previousStatus', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id, { status: 'waiting' });
    const before = Date.now();

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ status: 'done' });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('done');
    expect(response.body.previousStatus).toBe('waiting');
    const completedAt = new Date(response.body.completedAt).getTime();
    expect(completedAt).toBeGreaterThanOrEqual(before - 1000);
    expect(completedAt).toBeLessThanOrEqual(Date.now() + 1000);
  });

  test('выход из done обнуляет completedAt и сохраняет previousStatus', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id, { status: 'next' });
    const done = await request(app).patch(`/tasks/${task.id}`).set(authHeader(token)).send({ status: 'done' });
    expect(done.body.previousStatus).toBe('next');

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ status: 'someday' });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('someday');
    expect(response.body.completedAt).toBeNull();
    expect(response.body.previousStatus).toBe('next');
  });

  test('повторный вход в done перезапоминает предыдущий статус', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id);
    await request(app).patch(`/tasks/${task.id}`).set(authHeader(token)).send({ status: 'done' });
    await request(app).patch(`/tasks/${task.id}`).set(authHeader(token)).send({ status: 'next' });

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ status: 'done' });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('done');
    expect(response.body.completedAt).not.toBeNull();
    expect(response.body.previousStatus).toBe('next');
  });

  test('создание задачи сразу в done ставит completedAt без previousStatus', async () => {
    const { token } = await login();

    const response = await request(app)
      .post('/tasks')
      .set(authHeader(token))
      .send({ title: 'Сразу готово', status: 'done' });

    expect(response.status).toBe(201);
    expect(response.body.completedAt).not.toBeNull();
    expect(response.body.previousStatus).toBeNull();
  });
});

describe('Обновление waitingFor и projectId', () => {
  test('PATCH обновляет waitingFor', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id, { status: 'waiting', waitingFor: 'Ответ Иванова' });

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ waitingFor: 'Ответ Петрова' });

    expect(response.status).toBe(200);
    expect(response.body.waitingFor).toBe('Ответ Петрова');
  });

  test('PUT обновляет projectId и сбрасывает waitingFor', async () => {
    const { user, token } = await login();
    const firstProject = await createProject(user.id);
    const secondProject = await createProject(user.id);
    const task = await createTask(user.id, { projectId: firstProject.id, waitingFor: 'Ответ Иванова' });

    const response = await request(app)
      .put(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ title: task.title, projectId: secondProject.id });

    expect(response.status).toBe(200);
    expect(response.body.projectId).toBe(secondProject.id);
    expect(response.body.waitingFor).toBeNull();
  });
});

describe('Сброс флагов уведомлений при изменении дат', () => {
  test('изменение remindAt сбрасывает remindedAt, dueRemindedAt сохраняется', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id, { remindAt: '2030-03-01T10:00:00.000Z', dueDate: '2030-04-01T10:00:00.000Z' });
    const flags = new Date('2029-12-01T08:00:00.000Z');
    await Task.update({ remindedAt: flags, dueRemindedAt: flags }, { where: { id: task.id } });

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ remindAt: '2030-03-02T10:00:00.000Z' });

    expect(response.status).toBe(200);
    expect(response.body.remindedAt).toBeNull();
    expect(new Date(response.body.dueRemindedAt).getTime()).toBe(flags.getTime());
  });

  test('без изменения remindAt флаг remindedAt сохраняется', async () => {
    const { user, token } = await login();
    const remindAt = '2030-03-01T10:00:00.000Z';
    const task = await createTask(user.id, { remindAt });
    const remindedAt = new Date('2029-12-01T08:00:00.000Z');
    await Task.update({ remindedAt }, { where: { id: task.id } });

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ title: 'Другое название', remindAt });

    expect(response.status).toBe(200);
    expect(new Date(response.body.remindedAt).getTime()).toBe(remindedAt.getTime());
  });

  test('изменение dueDate сбрасывает dueRemindedAt', async () => {
    const { user, token } = await login();
    const task = await createTask(user.id, { dueDate: '2030-04-01T10:00:00.000Z' });
    const dueRemindedAt = new Date('2029-12-01T09:00:00.000Z');
    await Task.update({ dueRemindedAt }, { where: { id: task.id } });

    const response = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ dueDate: '2030-04-05T10:00:00.000Z' });

    expect(response.status).toBe(200);
    expect(response.body.dueRemindedAt).toBeNull();
  });

  test('без изменения dueDate флаг dueRemindedAt сохраняется (в том числе в PUT)', async () => {
    const { user, token } = await login();
    const dueDate = '2030-04-01T10:00:00.000Z';
    const task = await createTask(user.id, { dueDate });
    const dueRemindedAt = new Date('2029-12-01T09:00:00.000Z');
    await Task.update({ dueRemindedAt }, { where: { id: task.id } });

    const patchResponse = await request(app)
      .patch(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ notes: 'уточнение', dueDate });

    expect(patchResponse.status).toBe(200);
    expect(new Date(patchResponse.body.dueRemindedAt).getTime()).toBe(dueRemindedAt.getTime());

    const putResponse = await request(app)
      .put(`/tasks/${task.id}`)
      .set(authHeader(token))
      .send({ title: task.title, dueDate });

    expect(putResponse.status).toBe(200);
    expect(new Date(putResponse.body.dueRemindedAt).getTime()).toBe(dueRemindedAt.getTime());
  });
});

describe('Фильтр списка по projectId', () => {
  test('фильтр projectId отдаёт только задачи проекта', async () => {
    const { user, token } = await login();
    const firstProject = await createProject(user.id);
    const secondProject = await createProject(user.id);
    const firstTask = await createTask(user.id, { projectId: firstProject.id });
    const secondTask = await createTask(user.id, { projectId: firstProject.id });
    await createTask(user.id, { projectId: secondProject.id });
    await createTask(user.id);

    const response = await request(app).get('/tasks').query({ projectId: firstProject.id }).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(2);
    expect(response.body.items.map((item) => item.id).sort((a, b) => a - b)).toEqual(
      [firstTask.id, secondTask.id].sort((a, b) => a - b),
    );
    expect(response.body.items.every((item) => item.projectId === firstProject.id)).toBe(true);

    const secondResponse = await request(app)
      .get('/tasks')
      .query({ projectId: secondProject.id })
      .set(authHeader(token));

    expect(secondResponse.body.total).toBe(1);
    expect(secondResponse.body.items[0].projectId).toBe(secondProject.id);
  });
});
