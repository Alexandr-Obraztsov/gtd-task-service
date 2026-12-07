const request = require('supertest');
const createApp = require('../src/app');
const { Notification } = require('../src/models');
const {
  prepareDatabase,
  cleanupDatabase,
  closeDatabase,
  createUser,
  createNotification,
  authHeader,
} = require('./helpers/db');
const { ROLES } = require('../src/utils/roles');

// Маршрут | случаи (код ответа) | названия тестов
// GET /notifications | 200 (свои для user и admin, сортировка createdAt DESC/id DESC, фильтр unreadOnly, пагинация, unreadCount независимо от фильтра), 401, 400 (неверный limit, неверный offset, неизвестный параметр, не-boolean unreadOnly) | «user видит только свои уведомления…», «admin видит только свои уведомления», «сортировка: createdAt DESC, при равных датах id DESC», «фильтр unreadOnly отдаёт только непрочитанные», «пагинация: limit и offset…», «unreadCount считается по всем своим независимо от фильтра», «GET /notifications: без токена 401», «неверный limit (0)…», «неверный limit (101)…», «неверный offset…», «неизвестный параметр запроса…», «unreadOnly не boolean…»
// GET /notifications/unread-count | 200 (счётчик только своих), 401 | «unread-count считает только свои непрочитанные», «GET /notifications/unread-count: без токена 401»
// PATCH /notifications/read-all | 204 (readAt у всех своих, чужие не тронуты), 401 | «read-all ставит readAt всем своим и не трогает чужие», «PATCH /notifications/read-all: без токена 401»
// PATCH /notifications/:id/read | 200 (владелец), 200 (повторный вызов идемпотентен), 401, 403 FOREIGN_RESOURCE (чужое для user и moderator), 404, 400 (нечисловой id) | «read ставит readAt и возвращает уведомление», «повторный read идемпотентен», «PATCH /notifications/:id/read: без токена 401», «read чужого уведомления для user даёт 403», «read чужого уведомления для moderator даёт 403», «read несуществующего даёт 404», «read с нечисловым id даёт 400»
// DELETE /notifications/:id | 204 (владелец), 401, 403 FOREIGN_RESOURCE (чужое для user), 404, 400 (нечисловой id) | «DELETE удаляет своё уведомление», «DELETE /notifications/:id: без токена 401», «DELETE чужого уведомления даёт 403», «DELETE несуществующего даёт 404», «DELETE с нечисловым id даёт 400»
// GET /notifications, GET /notifications/unread-count, PATCH /notifications/read-all, PATCH /notifications/:id/read, DELETE /notifications/:id | 401 (без токена на каждом маршруте) | «без токена 401» в названиях каждого describe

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

describe('GET /notifications', () => {
  test('user видит только свои уведомления, чужие не видны', async () => {
    const { user, token } = await login(ROLES.USER);
    const own = await createNotification(user.id);
    const stranger = await createUser(ROLES.USER);
    await createNotification(stranger.id);

    const response = await request(app).get('/notifications').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(own.id);
    expect(response.body.items[0].ownerId).toBe(user.id);
    expect(response.body.limit).toBe(50);
    expect(response.body.offset).toBe(0);
  });

  test('admin видит только свои уведомления, чужие не видны', async () => {
    const owner = await createUser(ROLES.USER);
    await createNotification(owner.id);
    const { user: admin, token } = await login(ROLES.ADMIN);
    const adminOwn = await createNotification(admin.id);

    const response = await request(app).get('/notifications').set(authHeader(token));

    expect(response.status).toBe(200);
    const ownerIds = new Set(response.body.items.map((notification) => notification.ownerId));
    expect(ownerIds).toEqual(new Set([admin.id]));
    expect(ownerIds.has(owner.id)).toBe(false);
    expect(response.body.items.some((notification) => notification.id === adminOwn.id)).toBe(true);
  });

  test('сортировка: createdAt DESC, при равных датах id DESC', async () => {
    const { user, token } = await login(ROLES.USER);
    const older = await createNotification(user.id, { createdAt: new Date('2030-01-01T10:00:00.000Z') });
    const newer = await createNotification(user.id, { createdAt: new Date('2030-01-02T10:00:00.000Z') });
    const sameTimeFirst = await createNotification(user.id, { createdAt: new Date('2030-01-03T10:00:00.000Z') });
    const sameTimeSecond = await createNotification(user.id, { createdAt: new Date('2030-01-03T10:00:00.000Z') });

    const response = await request(app).get('/notifications').set(authHeader(token));

    expect(response.status).toBe(200);
    const ownIds = response.body.items.map((notification) => notification.id);
    expect(ownIds.indexOf(newer.id)).toBeLessThan(ownIds.indexOf(older.id));
    expect(ownIds.indexOf(sameTimeSecond.id)).toBeLessThan(ownIds.indexOf(sameTimeFirst.id));
  });

  test('фильтр unreadOnly отдаёт только непрочитанные', async () => {
    const { user, token } = await login(ROLES.USER);
    await createNotification(user.id);
    await createNotification(user.id);
    await createNotification(user.id, { readAt: new Date('2030-01-05T10:00:00.000Z') });

    const response = await request(app).get('/notifications?unreadOnly=true').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(2);
    expect(response.body.items.every((notification) => notification.readAt === null)).toBe(true);
  });

  test('пагинация: limit и offset режут отсортированный список, total полный', async () => {
    const { user, token } = await login(ROLES.USER);
    const first = await createNotification(user.id, { createdAt: new Date('2030-01-01T00:00:00.000Z') });
    const second = await createNotification(user.id, { createdAt: new Date('2030-01-02T00:00:00.000Z') });
    const third = await createNotification(user.id, { createdAt: new Date('2030-01-03T00:00:00.000Z') });

    const response = await request(app).get('/notifications?limit=2&offset=1').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(3);
    expect(response.body.limit).toBe(2);
    expect(response.body.offset).toBe(1);
    // Сортировка createdAt DESC: offset=1 пропускает самую новую (third).
    expect(response.body.items.map((notification) => notification.id)).toEqual([second.id, first.id]);
    expect(response.body.items.some((notification) => notification.id === third.id)).toBe(false);
  });

  test('unreadCount считается по всем своим независимо от фильтра', async () => {
    const { user, token } = await login(ROLES.USER);
    await createNotification(user.id);
    await createNotification(user.id, { readAt: new Date('2030-01-05T10:00:00.000Z') });

    const unfiltered = await request(app).get('/notifications').set(authHeader(token));
    const filtered = await request(app).get('/notifications?unreadOnly=true').set(authHeader(token));

    expect(unfiltered.status).toBe(200);
    expect(unfiltered.body.total).toBe(2);
    expect(unfiltered.body.unreadCount).toBe(1);
    expect(filtered.status).toBe(200);
    expect(filtered.body.total).toBe(1);
    expect(filtered.body.unreadCount).toBe(1);
  });

  test('GET /notifications: без токена 401', async () => {
    const response = await request(app).get('/notifications');
    expect(response.status).toBe(401);
  });

  test('неверный limit (0) даёт 400 VALIDATION_ERROR', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/notifications?limit=0').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('limit');
  });

  test('неверный limit (101) даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/notifications?limit=101').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('неверный offset даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/notifications?offset=-1').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('offset');
  });

  test('неизвестный параметр запроса даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/notifications?type=due').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('type');
  });

  test('unreadOnly не boolean даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/notifications?unreadOnly=возможно').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('unreadOnly');
  });
});

describe('GET /notifications/unread-count', () => {
  test('unread-count считает только свои непрочитанные', async () => {
    const { user, token } = await login(ROLES.USER);
    await createNotification(user.id);
    await createNotification(user.id);
    await createNotification(user.id, { readAt: new Date('2030-01-05T10:00:00.000Z') });
    const stranger = await createUser(ROLES.USER);
    await createNotification(stranger.id);

    const response = await request(app).get('/notifications/unread-count').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ unreadCount: 2 });
  });

  test('GET /notifications/unread-count: без токена 401', async () => {
    const response = await request(app).get('/notifications/unread-count');
    expect(response.status).toBe(401);
  });
});

describe('PATCH /notifications/read-all', () => {
  test('read-all ставит readAt всем своим и не трогает чужие', async () => {
    const { user, token } = await login(ROLES.USER);
    const ownUnread = await Promise.all([createNotification(user.id), createNotification(user.id)]);
    const ownAlreadyRead = await createNotification(user.id, { readAt: new Date('2030-01-05T10:00:00.000Z') });
    const stranger = await createUser(ROLES.USER);
    const foreignUnread = await createNotification(stranger.id);

    const response = await request(app).patch('/notifications/read-all').set(authHeader(token));

    expect(response.status).toBe(204);
    expect(response.body).toEqual({});
    for (const notification of ownUnread) {
      const reloaded = await Notification.findByPk(notification.id);
      expect(reloaded.readAt).not.toBeNull();
    }
    const stillRead = await Notification.findByPk(ownAlreadyRead.id);
    expect(stillRead.readAt.toISOString()).toBe('2030-01-05T10:00:00.000Z');
    const foreign = await Notification.findByPk(foreignUnread.id);
    expect(foreign.readAt).toBeNull();
  });

  test('PATCH /notifications/read-all: без токена 401', async () => {
    const response = await request(app).patch('/notifications/read-all');
    expect(response.status).toBe(401);
  });
});

describe('PATCH /notifications/:id/read', () => {
  test('read ставит readAt и возвращает уведомление', async () => {
    const { user, token } = await login(ROLES.USER);
    const notification = await createNotification(user.id);

    const response = await request(app).patch(`/notifications/${notification.id}/read`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(notification.id);
    expect(response.body.readAt).not.toBeNull();
    const reloaded = await Notification.findByPk(notification.id);
    expect(reloaded.readAt.toISOString()).toBe(response.body.readAt);
  });

  test('повторный read идемпотентен: readAt не меняется', async () => {
    const { user, token } = await login(ROLES.USER);
    const notification = await createNotification(user.id);
    const first = await request(app).patch(`/notifications/${notification.id}/read`).set(authHeader(token));
    expect(first.status).toBe(200);
    const readAt = first.body.readAt;

    const second = await request(app).patch(`/notifications/${notification.id}/read`).set(authHeader(token));

    expect(second.status).toBe(200);
    expect(second.body.readAt).toBe(readAt);
  });

  test('read чужого уведомления для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const notification = await createNotification(owner.id);
    const { token } = await login(ROLES.USER);

    const response = await request(app).patch(`/notifications/${notification.id}/read`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('read чужого уведомления для moderator тоже даёт 403', async () => {
    const owner = await createUser(ROLES.USER);
    const notification = await createNotification(owner.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).patch(`/notifications/${notification.id}/read`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('read несуществующего уведомления даёт 404 NOT_FOUND', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).patch('/notifications/999999999/read').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('read с нечисловым id даёт 400 VALIDATION_ERROR', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).patch('/notifications/abc/read').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('PATCH /notifications/:id/read: без токена 401', async () => {
    const response = await request(app).patch('/notifications/1/read');
    expect(response.status).toBe(401);
  });
});

describe('DELETE /notifications/:id', () => {
  test('DELETE удаляет своё уведомление', async () => {
    const { user, token } = await login(ROLES.USER);
    const notification = await createNotification(user.id);

    const response = await request(app).delete(`/notifications/${notification.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    expect(await Notification.findByPk(notification.id)).toBeNull();
  });

  test('DELETE чужого уведомления даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const notification = await createNotification(owner.id);
    const { token } = await login(ROLES.USER);

    const response = await request(app).delete(`/notifications/${notification.id}`).set(authHeader(token));

    expectForeignResource(response);
    expect(await Notification.findByPk(notification.id)).not.toBeNull();
  });

  test('DELETE несуществующего уведомления даёт 404 NOT_FOUND', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).delete('/notifications/999999999').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('DELETE с нечисловым id даёт 400 VALIDATION_ERROR', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).delete('/notifications/abc').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('DELETE /notifications/:id: без токена 401', async () => {
    const response = await request(app).delete('/notifications/1');
    expect(response.status).toBe(401);
  });
});
