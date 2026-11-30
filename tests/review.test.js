const request = require('supertest');
const createApp = require('../src/app');
const reviewService = require('../src/services/review.service');
const { User, sequelize } = require('../src/models');
const { TASK_STATUS } = require('../src/utils/taskStatus');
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
// GET /review/weekly | 200 (форма ответа; counts по шести статусам; completedLastWeek — в окне и раньше окна; overdue — просроченные по dueDate ASC, done не попадает; dueSoon — ближайшие 7 суток, дальнейшие не попадают; staleWaiting — старше 14 суток, свежие не попадают; projectsWithoutNext — без next, с next, без незавершённых, не-active проекты; someday-проекты; сортировки по имени; чужие данные не попадают; представление задач как в GET /tasks), 400 (любой query-параметр), 401 (без токена) | «обзор содержит все разделы контракта», «counts считает свои задачи по всем шести статусам», «completedLastWeek считает выполненные за 7 суток и не считает выполненные раньше», «overdue содержит просроченные незавершённые задачи по dueDate ASC и не содержит done», «dueSoon содержит задачи на ближайшие 7 суток и не содержит дальнейших», «staleWaiting содержит waiting-задачи старше 14 суток и не содержит свежие», «projectsWithoutNext содержит активные проекты без next и считает active», «проекты с next, без незавершённых и не-active не попадают в projectsWithoutNext», «someday отдаёт свои someday-проекты с id, name, description по name ASC», «чужие данные не попадают в обзор», «задачи в обзоре в том же представлении, что в GET /tasks», «параметры запроса дают 400», «без токена 401»
// review.service.getWeeklyReview (now параметром) | 200 (границы окон: completedAt = from и to включительно; dueDate = now в dueSoon, не в overdue; dueDate = now + 7 суток включительно; updatedAt = now − 14 суток не stale; сортировка projectsWithoutNext по name ASC, id ASC; now по умолчанию — текущее время; лимиты: overdue не более 20, dueSoon не более 20, staleWaiting не более 20, projectsWithoutNext не более 50, someday не более 50) | «completedAt на границах окна включается, вне окна нет», «dueDate = now попадает в dueSoon, но не в overdue», «dueDate = now + 7 суток включается в dueSoon, позже — нет», «updatedAt = now − 14 суток не staleWaiting, раньше — stale», «projectsWithoutNext сортируется по name ASC, при равных именах id ASC», «now по умолчанию — текущее время», «overdue не более 20 задач», «dueSoon не более 20 задач», «staleWaiting не более 20 задач», «projectsWithoutNext не более 50 проектов», «someday не более 50 проектов»

const app = createApp();

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SERVICE_NOW = new Date('2030-01-15T12:00:00.000Z');

function addTime(base, ms) {
  return new Date(base.getTime() + ms);
}

function expectValidationError(response) {
  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('VALIDATION_ERROR');
}

async function login(role) {
  const user = await createUser(role);
  const response = await request(app).post('/auth/login').send({ email: user.email, password: user.password });
  expect(response.status).toBe(200);
  return { user, token: response.body.accessToken };
}

// Задача нужна с заданным временем последнего изменения, а Sequelize при
// create/update всегда проставляет актуальное updatedAt сам (даже с silent),
// поэтому значение правится прямым UPDATE.
async function backdateTask(task, updatedAt) {
  await sequelize.query('UPDATE tasks SET "updatedAt" = $updatedAt WHERE id = $id', {
    bind: { updatedAt, id: task.id },
  });
  return task;
}

beforeAll(prepareDatabase);
afterAll(async () => {
  await cleanupDatabase();
  await closeDatabase();
});

describe('GET /review/weekly', () => {
  test('обзор содержит все разделы контракта', async () => {
    const { token } = await login('user');

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(new Date(response.body.generatedAt).toISOString()).toBe(response.body.generatedAt);
    expect(new Date(response.body.period.to).getTime()).toBe(new Date(response.body.generatedAt).getTime());
    expect(new Date(response.body.period.from).getTime()).toBe(
      new Date(response.body.period.to).getTime() - 7 * DAY
    );
    expect(response.body.counts).toEqual({
      inbox: 0,
      next: 0,
      waiting: 0,
      scheduled: 0,
      someday: 0,
      done: 0,
    });
    expect(response.body.completedLastWeek).toBe(0);
    expect(response.body.overdue).toEqual([]);
    expect(response.body.dueSoon).toEqual([]);
    expect(response.body.projectsWithoutNext).toEqual([]);
    expect(response.body.staleWaiting).toEqual([]);
    expect(response.body.someday).toEqual([]);
  });

  test('counts считает свои задачи по всем шести статусам', async () => {
    const { user, token } = await login('user');
    const now = new Date();
    await createTask(user.id, { status: TASK_STATUS.INBOX });
    await createTask(user.id, { status: TASK_STATUS.NEXT });
    await createTask(user.id, { status: TASK_STATUS.WAITING, waitingFor: 'Заказчика' });
    await createTask(user.id, { status: TASK_STATUS.SCHEDULED, dueDate: addTime(now, 3 * DAY) });
    await createTask(user.id, { status: TASK_STATUS.SOMEDAY });
    await createTask(user.id, { status: TASK_STATUS.DONE, completedAt: addTime(now, -DAY) });

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.counts).toEqual({
      inbox: 1,
      next: 1,
      waiting: 1,
      scheduled: 1,
      someday: 1,
      done: 1,
    });
  });

  test('completedLastWeek считает выполненные за 7 суток и не считает выполненные раньше', async () => {
    const { user, token } = await login('user');
    const now = new Date();
    await createTask(user.id, { status: TASK_STATUS.DONE, completedAt: addTime(now, -3 * DAY) });
    await createTask(user.id, { status: TASK_STATUS.DONE, completedAt: addTime(now, -10 * DAY) });

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.completedLastWeek).toBe(1);
  });

  test('overdue содержит просроченные незавершённые задачи по dueDate ASC и не содержит done', async () => {
    const { user, token } = await login('user');
    const now = new Date();
    // Порядок создания обратен порядку dueDate — проверяем сортировку ответа.
    const later = await createTask(user.id, { status: TASK_STATUS.NEXT, dueDate: addTime(now, -DAY) });
    const earlier = await createTask(user.id, { status: TASK_STATUS.INBOX, dueDate: addTime(now, -2 * DAY) });
    await createTask(user.id, { status: TASK_STATUS.DONE, completedAt: addTime(now, -DAY), dueDate: addTime(now, -3 * DAY) });
    await createTask(user.id, { status: TASK_STATUS.INBOX, dueDate: addTime(now, DAY) });

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.overdue.map((task) => task.id)).toEqual([earlier.id, later.id]);
    expect(response.body.overdue.every((task) => task.status !== TASK_STATUS.DONE)).toBe(true);
  });

  test('dueSoon содержит задачи на ближайшие 7 суток и не содержит дальнейших', async () => {
    const { user, token } = await login('user');
    const now = new Date();
    const far = await createTask(user.id, { status: TASK_STATUS.SCHEDULED, dueDate: addTime(now, 9 * DAY) });
    const soonLater = await createTask(user.id, { status: TASK_STATUS.SCHEDULED, dueDate: addTime(now, 5 * DAY) });
    const soonEarlier = await createTask(user.id, { status: TASK_STATUS.NEXT, dueDate: addTime(now, 2 * DAY) });
    await createTask(user.id, { status: TASK_STATUS.DONE, completedAt: now, dueDate: addTime(now, DAY) });

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.dueSoon.map((task) => task.id)).toEqual([soonEarlier.id, soonLater.id]);
    expect(response.body.dueSoon.some((task) => task.id === far.id)).toBe(false);
  });

  test('staleWaiting содержит waiting-задачи старше 14 суток и не содержит свежие', async () => {
    const { user, token } = await login('user');
    const now = new Date();
    const staleLater = await backdateTask(
      await createTask(user.id, { status: TASK_STATUS.WAITING, waitingFor: 'Поставщика' }),
      addTime(now, -15 * DAY)
    );
    const staleEarlier = await backdateTask(
      await createTask(user.id, { status: TASK_STATUS.WAITING, waitingFor: 'Ответа заказчика' }),
      addTime(now, -30 * DAY)
    );
    await createTask(user.id, { status: TASK_STATUS.WAITING, waitingFor: 'Свежий ответ' });

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.staleWaiting.map((task) => task.id)).toEqual([staleEarlier.id, staleLater.id]);
    expect(response.body.staleWaiting.every((task) => task.status === TASK_STATUS.WAITING)).toBe(true);
  });

  test('projectsWithoutNext содержит активные проекты без next и считает active', async () => {
    const { user, token } = await login('user');
    const project = await createProject(user.id, { name: 'Проект без следующего действия' });
    await createTask(user.id, { projectId: project.id, status: TASK_STATUS.INBOX });
    await createTask(user.id, { projectId: project.id, status: TASK_STATUS.WAITING });

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.projectsWithoutNext).toEqual([
      { id: project.id, name: project.name, active: 2 },
    ]);
  });

  test('проекты с next, без незавершённых и не-active не попадают в projectsWithoutNext', async () => {
    const { user, token } = await login('user');
    const withNext = await createProject(user.id, { name: 'С следующим действием' });
    const onlyDone = await createProject(user.id, { name: 'Только выполненные' });
    const doneProject = await createProject(user.id, { name: 'Завершённый проект', status: 'done' });
    await createProject(user.id, { name: 'Отложенный проект', status: 'someday' });
    await createTask(user.id, { projectId: withNext.id, status: TASK_STATUS.INBOX });
    await createTask(user.id, { projectId: withNext.id, status: TASK_STATUS.NEXT });
    await createTask(user.id, {
      projectId: onlyDone.id,
      status: TASK_STATUS.DONE,
      completedAt: new Date(),
    });
    await createTask(user.id, { projectId: doneProject.id, status: TASK_STATUS.INBOX });

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.projectsWithoutNext).toEqual([]);
  });

  test('someday отдаёт свои someday-проекты с id, name, description по name ASC', async () => {
    const { user, token } = await login('user');
    const active = await createProject(user.id, { name: 'Активный', status: 'active' });
    const beta = await createProject(user.id, { name: 'Бета', status: 'someday', description: 'Отложить до лета' });
    const alpha = await createProject(user.id, { name: 'Альфа', status: 'someday' });

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.someday).toEqual([
      { id: alpha.id, name: alpha.name, description: '' },
      { id: beta.id, name: beta.name, description: 'Отложить до лета' },
    ]);
    expect(response.body.someday.some((project) => project.id === active.id)).toBe(false);
  });

  test('чужие данные не попадают в обзор', async () => {
    const { user, token } = await login('user');
    const stranger = await createUser('moderator');
    const now = new Date();
    await createTask(stranger.id, { status: TASK_STATUS.NEXT, dueDate: addTime(now, -DAY) });
    await createTask(stranger.id, { status: TASK_STATUS.SCHEDULED, dueDate: addTime(now, DAY) });
    await backdateTask(await createTask(stranger.id, { status: TASK_STATUS.WAITING }), addTime(now, -20 * DAY));
    await createTask(stranger.id, { status: TASK_STATUS.DONE, completedAt: addTime(now, -DAY) });
    await createProject(stranger.id, { name: 'Чужой проект без next' });
    await createProject(stranger.id, { name: 'Чужой someday', status: 'someday' });
    await createTask(user.id, { status: TASK_STATUS.INBOX });

    const response = await request(app).get('/review/weekly').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.counts).toEqual({
      inbox: 1,
      next: 0,
      waiting: 0,
      scheduled: 0,
      someday: 0,
      done: 0,
    });
    expect(response.body.completedLastWeek).toBe(0);
    expect(response.body.overdue).toEqual([]);
    expect(response.body.dueSoon).toEqual([]);
    expect(response.body.staleWaiting).toEqual([]);
    expect(response.body.projectsWithoutNext).toEqual([]);
    expect(response.body.someday).toEqual([]);
  });

  test('задачи в обзоре в том же представлении, что в GET /tasks', async () => {
    const { user, token } = await login('user');
    const now = new Date();
    const task = await createTask(user.id, { status: TASK_STATUS.NEXT, dueDate: addTime(now, -DAY) });

    const reviewResponse = await request(app).get('/review/weekly').set(authHeader(token));
    const taskResponse = await request(app).get(`/tasks/${task.id}`).set(authHeader(token));

    expect(reviewResponse.status).toBe(200);
    expect(taskResponse.status).toBe(200);
    expect(reviewResponse.body.overdue[0]).toEqual(taskResponse.body);
  });

  test('параметры запроса дают 400', async () => {
    const { token } = await login('user');

    const statusParam = await request(app).get('/review/weekly?status=next').set(authHeader(token));
    const limitParam = await request(app).get('/review/weekly?limit=5').set(authHeader(token));

    expectValidationError(statusParam);
    expectValidationError(limitParam);
  });

  test('без токена 401', async () => {
    const response = await request(app).get('/review/weekly');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});

describe('review.service.getWeeklyReview (now параметром)', () => {
  async function actorFor(credentials) {
    return User.findByPk(credentials.id);
  }

  test('completedAt на границах окна включается, вне окна нет', async () => {
    const credentials = await createUser('user');
    const from = addTime(SERVICE_NOW, -7 * DAY);
    await createTask(credentials.id, { status: TASK_STATUS.DONE, completedAt: from });
    await createTask(credentials.id, { status: TASK_STATUS.DONE, completedAt: SERVICE_NOW });
    await createTask(credentials.id, { status: TASK_STATUS.DONE, completedAt: addTime(from, -1) });
    await createTask(credentials.id, { status: TASK_STATUS.DONE, completedAt: addTime(SERVICE_NOW, HOUR) });
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.completedLastWeek).toBe(2);
    expect(review.period).toEqual({ from: from.toISOString(), to: SERVICE_NOW.toISOString() });
    expect(review.generatedAt).toBe(SERVICE_NOW.toISOString());
  });

  test('dueDate = now попадает в dueSoon, но не в overdue', async () => {
    const credentials = await createUser('user');
    await createTask(credentials.id, { status: TASK_STATUS.NEXT, dueDate: SERVICE_NOW });
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.overdue.map((task) => task.id)).toEqual([]);
    expect(review.dueSoon).toHaveLength(1);
    expect(review.dueSoon[0].dueDate.toISOString()).toBe(SERVICE_NOW.toISOString());
  });

  test('dueDate = now + 7 суток включается в dueSoon, позже — нет', async () => {
    const credentials = await createUser('user');
    const atEdge = await createTask(credentials.id, {
      status: TASK_STATUS.SCHEDULED,
      dueDate: addTime(SERVICE_NOW, 7 * DAY),
    });
    await createTask(credentials.id, {
      status: TASK_STATUS.SCHEDULED,
      dueDate: addTime(SERVICE_NOW, 7 * DAY + 1),
    });
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.dueSoon.map((task) => task.id)).toEqual([atEdge.id]);
  });

  test('updatedAt = now − 14 суток не staleWaiting, раньше — stale', async () => {
    const credentials = await createUser('user');
    const stale = await backdateTask(
      await createTask(credentials.id, { status: TASK_STATUS.WAITING }),
      addTime(SERVICE_NOW, -14 * DAY - 1)
    );
    await backdateTask(
      await createTask(credentials.id, { status: TASK_STATUS.WAITING }),
      addTime(SERVICE_NOW, -14 * DAY)
    );
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.staleWaiting.map((task) => task.id)).toEqual([stale.id]);
  });

  test('projectsWithoutNext сортируется по name ASC, при равных именах id ASC', async () => {
    const credentials = await createUser('user');
    // Оба проекта зовутся «Альфа»: меньший id должен идти раньше большего.
    const alphaLowerId = await createProject(credentials.id, { name: 'Альфа' });
    const alphaHigherId = await createProject(credentials.id, { name: 'Альфа' });
    const beta = await createProject(credentials.id, { name: 'Бета' });
    for (const project of [alphaLowerId, alphaHigherId, beta]) {
      await createTask(credentials.id, { projectId: project.id, status: TASK_STATUS.INBOX });
    }
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.projectsWithoutNext.map((project) => project.id)).toEqual([
      alphaLowerId.id,
      alphaHigherId.id,
      beta.id,
    ]);
  });

  test('projectsWithoutNext и someday идут в одном порядке name ASC, id ASC независимо от порядка вставки', async () => {
    const credentials = await createUser('user');
    // Проекты вставляются в обратном порядке имён: без упорядочивания в SQL
    // (замечание 4а ревью — единый порядок с someday) список шёл бы в порядке
    // вставки, то есть в порядке строк таблицы.
    const beta = await createProject(credentials.id, { name: 'Бета' });
    const alpha = await createProject(credentials.id, { name: 'Альфа' });
    const betaSomeday = await createProject(credentials.id, { name: 'Бета-отложенный', status: 'someday' });
    const alphaSomeday = await createProject(credentials.id, { name: 'Альфа-отложенный', status: 'someday' });
    await createTask(credentials.id, { projectId: beta.id, status: TASK_STATUS.INBOX });
    await createTask(credentials.id, { projectId: alpha.id, status: TASK_STATUS.INBOX });
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.projectsWithoutNext.map((project) => project.id)).toEqual([alpha.id, beta.id]);
    expect(review.someday.map((project) => project.id)).toEqual([alphaSomeday.id, betaSomeday.id]);
  });

  test('now по умолчанию — текущее время', async () => {
    const credentials = await createUser('user');
    const actor = await actorFor(credentials);
    const before = new Date();

    const review = await reviewService.getWeeklyReview(actor);

    expect(new Date(review.generatedAt).getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(new Date(review.generatedAt).getTime()).toBeLessThan(before.getTime() + 10 * 1000);
    expect(review.period.to).toBe(review.generatedAt);
  });

  test('overdue не более 20 задач', async () => {
    const credentials = await createUser('user');
    for (let i = 0; i < 21; i += 1) {
      await createTask(credentials.id, { status: TASK_STATUS.INBOX, dueDate: addTime(SERVICE_NOW, -i * DAY) });
    }
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.overdue).toHaveLength(20);
    const dueDates = review.overdue.map((task) => new Date(task.dueDate).getTime());
    expect(dueDates).toEqual([...dueDates].sort((a, b) => a - b));
  });

  test('dueSoon не более 20 задач', async () => {
    const credentials = await createUser('user');
    for (let i = 0; i < 21; i += 1) {
      await createTask(credentials.id, { status: TASK_STATUS.SCHEDULED, dueDate: addTime(SERVICE_NOW, i * HOUR) });
    }
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.dueSoon).toHaveLength(20);
    const dueDates = review.dueSoon.map((task) => new Date(task.dueDate).getTime());
    expect(dueDates).toEqual([...dueDates].sort((a, b) => a - b));
  });

  test('staleWaiting не более 20 задач', async () => {
    const credentials = await createUser('user');
    for (let i = 0; i < 21; i += 1) {
      await backdateTask(
        await createTask(credentials.id, { status: TASK_STATUS.WAITING, waitingFor: `Источник-${i}` }),
        addTime(SERVICE_NOW, -15 * DAY - i * HOUR)
      );
    }
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.staleWaiting).toHaveLength(20);
    const updatedAts = review.staleWaiting.map((task) => new Date(task.updatedAt).getTime());
    expect(updatedAts).toEqual([...updatedAts].sort((a, b) => a - b));
  });

  test('projectsWithoutNext не более 50 проектов', async () => {
    const credentials = await createUser('user');
    for (let i = 0; i < 51; i += 1) {
      const project = await createProject(credentials.id, { name: `Проект ${String(i).padStart(2, '0')}` });
      await createTask(credentials.id, { projectId: project.id, status: TASK_STATUS.INBOX });
    }
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.projectsWithoutNext).toHaveLength(50);
    const names = review.projectsWithoutNext.map((project) => project.name);
    expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : 1)));
  });

  test('someday не более 50 проектов', async () => {
    const credentials = await createUser('user');
    for (let i = 0; i < 51; i += 1) {
      await createProject(credentials.id, { name: `Проект ${String(i).padStart(2, '0')}`, status: 'someday' });
    }
    const actor = await actorFor(credentials);

    const review = await reviewService.getWeeklyReview(actor, { now: SERVICE_NOW });

    expect(review.someday).toHaveLength(50);
    expect(review.someday[0].name < review.someday[49].name).toBe(true);
  });
});
