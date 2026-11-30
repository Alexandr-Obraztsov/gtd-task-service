const request = require('supertest');
const createApp = require('../src/app');
const { Context, Task, Project, Notification, RefreshToken } = require('../src/models');
const {
  prepareDatabase,
  cleanupDatabase,
  closeDatabase,
  createUser,
  createContext,
  createTask,
  createProject,
  createNotification,
  authHeader,
} = require('./helpers/db');
const { ROLES } = require('../src/utils/roles');

// Маршрут | случаи (код ответа) | названия тестов
// GET /users | 200 (moderator и admin: страница {items,total,limit,offset} с публичными полями без passwordHash; фильтр role), 401, 403 INSUFFICIENT_ROLE (роль user), 400 (role=мусор, неверный limit) | «moderator видит список пользователей с публичными полями», «admin тоже видит список», «фильтр role отдаёт только пользователей этой роли», «GET /users: роль user даёт 403 INSUFFICIENT_ROLE», «GET /users: без токена 401», «GET /users: несуществующая роль даёт 400», «GET /users: неверный limit даёт 400»
// GET /users/:id | 200 (moderator и admin), 401, 403 INSUFFICIENT_ROLE (роль user), 404, 400 (нечисловой id) | «moderator читает пользователя по id», «admin читает пользователя по id», «GET /users/:id: роль user даёт 403», «GET: несуществующий пользователь даёт 404», «GET: нечисловой id даёт 400», «GET /users/:id: без токена 401»
// PATCH /users/:id/role | 200 (admin меняет роль; ответ с новой ролью), 401, 403 INSUFFICIENT_ROLE (moderator), 409 CONFLICT (смена собственной роли), 404, 400 (несуществующая роль, нет role, нечисловой id) | «admin повышает пользователя до moderator», «admin понижает moderator обратно до user», «PATCH /users/:id/role: moderator даёт 403 INSUFFICIENT_ROLE», «смена собственной роли даёт 409 CONFLICT», «PATCH: несуществующий пользователь даёт 404», «PATCH: несуществующая роль даёт 400», «PATCH: без поля role даёт 400», «PATCH: нечисловой id даёт 400», «PATCH /users/:id/role: без токена 401»
// DELETE /users/:id | 204 (admin удаляет чужого; каскад: contexts/tasks/projects/notifications/refreshTokens удалены), 401, 403 INSUFFICIENT_ROLE (moderator), 409 CONFLICT (удаление себя), 404, 400 (нечисловой id) | «admin удаляет пользователя», «каскадное удаление: данные пользователя удалены», «DELETE /users/:id: moderator даёт 403», «удаление собственной учётной записи даёт 409 CONFLICT», «DELETE: несуществующий пользователь даёт 404», «DELETE: нечисловой id даёт 400», «DELETE /users/:id: без токена 401»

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

const PUBLIC_FIELDS = ['email', 'id', 'role', 'emailNotifications', 'createdAt', 'updatedAt'].sort();

describe('GET /users', () => {
  test('moderator видит список пользователей с публичными полями', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).get('/users').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.limit).toBe(20);
    expect(response.body.offset).toBe(0);
    const found = response.body.items.find((item) => item.id === target.id);
    expect(found).toBeDefined();
    expect(found.email).toBe(target.email);
    expect(found.role).toBe(ROLES.USER);
    expect(Object.keys(found).sort()).toEqual(PUBLIC_FIELDS);
  });

  test('admin тоже видит список', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app).get('/users').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.items.some((item) => item.id === target.id)).toBe(true);
  });

  test('фильтр role отдаёт только пользователей этой роли', async () => {
    const moderator = await createUser(ROLES.MODERATOR);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app).get('/users?role=moderator').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.total).toBeGreaterThanOrEqual(1);
    const ids = new Set(response.body.items.map((item) => item.id));
    expect(ids.has(moderator.id)).toBe(true);
    for (const item of response.body.items) {
      expect(item.role).toBe(ROLES.MODERATOR);
    }
  });

  test('GET /users: роль user даёт 403 INSUFFICIENT_ROLE', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/users').set(authHeader(token));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
  });

  test('GET /users: без токена 401', async () => {
    const response = await request(app).get('/users');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });

  test('GET /users: несуществующая роль даёт 400', async () => {
    const { token } = await login(ROLES.MODERATOR);
    const response = await request(app).get('/users?role=superadmin').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('role');
  });

  test('GET /users: неверный limit даёт 400', async () => {
    const { token } = await login(ROLES.MODERATOR);
    const response = await request(app).get('/users?limit=0').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /users/:id', () => {
  test('moderator читает пользователя по id', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).get(`/users/${target.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(target.id);
    expect(response.body.email).toBe(target.email);
    expect(response.body).not.toHaveProperty('passwordHash');
  });

  test('admin читает пользователя по id', async () => {
    const target = await createUser(ROLES.MODERATOR);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app).get(`/users/${target.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(target.id);
  });

  test('GET /users/:id: роль user даёт 403', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.USER);
    const response = await request(app).get(`/users/${target.id}`).set(authHeader(token));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
  });

  test('GET: несуществующий пользователь даёт 404', async () => {
    const { token } = await login(ROLES.MODERATOR);
    const response = await request(app).get('/users/999999999').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('GET: нечисловой id даёт 400', async () => {
    const { token } = await login(ROLES.MODERATOR);
    const response = await request(app).get('/users/not-a-number').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('id');
  });

  test('GET /users/:id: без токена 401', async () => {
    const response = await request(app).get('/users/1');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});

describe('PATCH /users/:id/role', () => {
  test('admin повышает пользователя до moderator', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app)
      .patch(`/users/${target.id}/role`)
      .set(authHeader(token))
      .send({ role: 'moderator' });

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(target.id);
    expect(response.body.role).toBe('moderator');
  });

  test('admin понижает moderator обратно до user', async () => {
    const target = await createUser(ROLES.MODERATOR);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app)
      .patch(`/users/${target.id}/role`)
      .set(authHeader(token))
      .send({ role: 'user' });

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('user');
  });

  test('PATCH /users/:id/role: moderator даёт 403 INSUFFICIENT_ROLE', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app)
      .patch(`/users/${target.id}/role`)
      .set(authHeader(token))
      .send({ role: 'moderator' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
  });

  test('смена собственной роли даёт 409 CONFLICT', async () => {
    const { user, token } = await login(ROLES.ADMIN);

    const response = await request(app)
      .patch(`/users/${user.id}/role`)
      .set(authHeader(token))
      .send({ role: 'user' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  test('PATCH: несуществующий пользователь даёт 404', async () => {
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app)
      .patch('/users/999999999/role')
      .set(authHeader(token))
      .send({ role: 'moderator' });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('PATCH: несуществующая роль даёт 400', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app)
      .patch(`/users/${target.id}/role`)
      .set(authHeader(token))
      .send({ role: 'superadmin' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('PATCH: без поля role даёт 400', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app).patch(`/users/${target.id}/role`).set(authHeader(token)).send({});
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('PATCH: нечисловой id даёт 400', async () => {
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app)
      .patch('/users/not-a-number/role')
      .set(authHeader(token))
      .send({ role: 'moderator' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('PATCH /users/:id/role: без токена 401', async () => {
    const response = await request(app).patch('/users/1/role').send({ role: 'moderator' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});

describe('DELETE /users/:id', () => {
  test('admin удаляет пользователя', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app).delete(`/users/${target.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
  });

  test('каскадное удаление: данные пользователя удалены', async () => {
    const target = await createUser(ROLES.USER);
    const context = await createContext(target.id);
    const project = await createProject(target.id);
    await createTask(target.id, { contextId: context.id, projectId: project.id });
    await createNotification(target.id);
    // refresh-токен появляется при входе пользователя в систему.
    const loginResponse = await request(app)
      .post('/auth/login')
      .send({ email: target.email, password: target.password });
    expect(loginResponse.status).toBe(200);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app).delete(`/users/${target.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    expect(await Context.count({ where: { ownerId: target.id } })).toBe(0);
    expect(await Task.count({ where: { ownerId: target.id } })).toBe(0);
    expect(await Project.count({ where: { ownerId: target.id } })).toBe(0);
    expect(await Notification.count({ where: { ownerId: target.id } })).toBe(0);
    expect(await RefreshToken.count({ where: { userId: target.id } })).toBe(0);
  });

  test('DELETE /users/:id: moderator даёт 403', async () => {
    const target = await createUser(ROLES.USER);
    const { token } = await login(ROLES.MODERATOR);
    const response = await request(app).delete(`/users/${target.id}`).set(authHeader(token));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
  });

  test('удаление собственной учётной записи даёт 409 CONFLICT', async () => {
    const { user, token } = await login(ROLES.ADMIN);
    const response = await request(app).delete(`/users/${user.id}`).set(authHeader(token));
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  test('DELETE: несуществующий пользователь даёт 404', async () => {
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app).delete('/users/999999999').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('DELETE: нечисловой id даёт 400', async () => {
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app).delete('/users/not-a-number').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('DELETE /users/:id: без токена 401', async () => {
    const response = await request(app).delete('/users/1');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});
