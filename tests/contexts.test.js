const request = require('supertest');
const createApp = require('../src/app');
const { Context, Task } = require('../src/models');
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
// GET /contexts/public | 200 (только публичные, публичные поля id/name/ownerId/createdAt, пагинация), 400 (неверный limit) | «public: отдаёт только публичные контексты без приватных», «public: отдаёт публичные поля с ownerId без isPublic», «public: пагинация limit и offset», «GET /contexts/public: неверный limit даёт 400»
// GET /contexts | 200 (свои для user; все для moderator и admin; фильтр ownerId), 401, 403 FOREIGN_RESOURCE (user с чужим ownerId), 400 (неверный limit, неизвестный параметр) | «user видит только свои контексты», «moderator и admin видят все контексты», «фильтр ownerId отдаёт контексты указанного пользователя», «GET /contexts: user с чужим ownerId даёт 403 FOREIGN_RESOURCE», «GET /contexts: без токена 401», «GET /contexts: неверный limit даёт 400», «GET /contexts: неизвестный параметр даёт 400»
// POST /contexts | 201 (создание с name и isPublic, владелец = актёр), 401, 400 (имя без @, короткое имя, длинное имя, неизвестное поле), 409 (дубликат имени у того же владельца) | «POST создаёт приватный контекст по умолчанию», «POST создаёт публичный контекст с указанным isPublic», «POST /contexts: без токена 401», «POST: имя без @ даёт 400», «POST: короткое имя даёт 400», «POST: имя длиннее 50 даёт 400», «POST: неизвестное поле даёт 400», «POST: дубликат имени у того же владельца даёт 409 CONFLICT»
// GET /contexts/:id | 200 (владелец; moderator и admin читают чужой), 401, 403 FOREIGN_RESOURCE (чужой для user), 404, 400 (нечисловой id) | «владелец читает свой контекст», «moderator читает чужой контекст», «GET: чужой контекст для user даёт 403 FOREIGN_RESOURCE», «GET: несуществующий контекст даёт 404», «GET: нечисловой id даёт 400», «GET /contexts/:id: без токена 401»
// PATCH /contexts/:id | 200 (переименование, переключение isPublic), 401, 403 FOREIGN_RESOURCE (чужой для user и moderator), 404, 400 (пустое тело, неизвестное поле), 409 (переименование в существующее имя) | «PATCH переименовывает контекст», «PATCH переключает публичность», «PATCH: чужой контекст для user даёт 403 FOREIGN_RESOURCE», «PATCH: чужой контекст для moderator даёт 403 FOREIGN_RESOURCE», «PATCH: несуществующий контекст даёт 404», «PATCH: пустое тело даёт 400», «PATCH: неизвестное поле даёт 400», «PATCH: переименование в существующее имя даёт 409 CONFLICT», «PATCH /contexts/:id: без токена 401»
// DELETE /contexts/:id | 204 (владелец; admin чужой), 401, 403 FOREIGN_RESOURCE (чужой для user и moderator), 404, 400 (нечисловой id); у задач contextId становится null | «DELETE удаляет свой контекст», «DELETE: admin удаляет чужой контекст», «DELETE: чужой контекст для user даёт 403 FOREIGN_RESOURCE», «DELETE: чужой контекст для moderator даёт 403 FOREIGN_RESOURCE», «DELETE: несуществующий контекст даёт 404», «DELETE: нечисловой id даёт 400», «DELETE /contexts/:id: без токена 401», «после удаления контекста у задач contextId становится null»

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

describe('GET /contexts/public', () => {
  test('public: отдаёт только публичные контексты без приватных', async () => {
    const owner = await createUser(ROLES.USER);
    const publicOne = await createContext(owner.id, { name: '@Открытый', isPublic: true });
    await createContext(owner.id, { name: '@Закрытый', isPublic: false });

    const response = await request(app).get('/contexts/public');

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(publicOne.id);
    expect(response.body.limit).toBe(20);
    expect(response.body.offset).toBe(0);
  });

  test('public: отдаёт публичные поля с ownerId без isPublic', async () => {
    const owner = await createUser(ROLES.USER);
    await createContext(owner.id, { name: '@Каталог', isPublic: true });

    const response = await request(app).get('/contexts/public');

    expect(response.status).toBe(200);
    expect(Object.keys(response.body.items[0]).sort()).toEqual(['createdAt', 'id', 'name', 'ownerId']);
    // ownerId нужен клиенту для пометки «Ваш» по принадлежности (T20, требование 3);
    // isPublic по-прежнему не отдаётся — в публичном каталоге всё публично.
    expect(response.body.items[0].ownerId).toBe(owner.id);
  });

  test('public: пагинация limit и offset режут отсортированный список, total полный', async () => {
    const owner = await createUser(ROLES.USER);
    await createContext(owner.id, { name: '@Ааа', isPublic: true });
    await createContext(owner.id, { name: '@Ббб', isPublic: true });
    await createContext(owner.id, { name: '@Ввв', isPublic: true });

    const full = await request(app).get('/contexts/public?limit=100');
    expect(full.status).toBe(200);
    const sortedNames = full.body.items.map((item) => item.name);
    expect(sortedNames).toEqual(expect.arrayContaining(['@Ааа', '@Ббб', '@Ввв']));

    const firstPage = await request(app).get('/contexts/public?limit=2&offset=0');
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.total).toBe(full.body.total);
    expect(firstPage.body.items.map((item) => item.name)).toEqual(sortedNames.slice(0, 2));

    const secondPage = await request(app).get('/contexts/public?limit=2&offset=2');
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.items.map((item) => item.name)).toEqual(sortedNames.slice(2, 4));
  });

  test('GET /contexts/public: неверный limit даёт 400', async () => {
    const response = await request(app).get('/contexts/public?limit=0');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /contexts', () => {
  test('user видит только свои контексты', async () => {
    const { user, token } = await login(ROLES.USER);
    const own = await createContext(user.id);
    const stranger = await createUser(ROLES.USER);
    await createContext(stranger.id);

    const response = await request(app).get('/contexts').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(own.id);
    expect(response.body.items[0].ownerId).toBe(user.id);
    expect(response.body.items[0]).toHaveProperty('isPublic');
  });

  test('moderator и admin видят все контексты', async () => {
    const first = await createUser(ROLES.USER);
    await createContext(first.id);
    const second = await createUser(ROLES.USER);
    await createContext(second.id);

    for (const role of [ROLES.MODERATOR, ROLES.ADMIN]) {
      const { token } = await login(role);
      const response = await request(app).get('/contexts').set(authHeader(token));
      expect(response.status).toBe(200);
      const ownerIds = new Set(response.body.items.map((item) => item.ownerId));
      expect(ownerIds.has(first.id)).toBe(true);
      expect(ownerIds.has(second.id)).toBe(true);
    }
  });

  test('фильтр ownerId отдаёт контексты указанного пользователя', async () => {
    const target = await createUser(ROLES.USER);
    const context = await createContext(target.id);
    const stranger = await createUser(ROLES.USER);
    await createContext(stranger.id);

    const { token } = await login(ROLES.MODERATOR);
    const response = await request(app).get(`/contexts?ownerId=${target.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.items[0].id).toBe(context.id);
  });

  test('GET /contexts: user с чужим ownerId даёт 403 FOREIGN_RESOURCE', async () => {
    const stranger = await createUser(ROLES.USER);
    const { token } = await login(ROLES.USER);

    const response = await request(app).get(`/contexts?ownerId=${stranger.id}`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('GET /contexts: без токена 401', async () => {
    const response = await request(app).get('/contexts');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });

  test('GET /contexts: неверный limit даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/contexts?limit=101').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('GET /contexts: неизвестный параметр даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/contexts?hack=1').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /contexts', () => {
  test('POST создаёт приватный контекст по умолчанию', async () => {
    const { user, token } = await login(ROLES.USER);

    const response = await request(app).post('/contexts').set(authHeader(token)).send({ name: '@Офис' });

    expect(response.status).toBe(201);
    expect(response.body.name).toBe('@Офис');
    expect(response.body.isPublic).toBe(false);
    expect(response.body.ownerId).toBe(user.id);
    expect(response.body.id).toEqual(expect.any(Number));
  });

  test('POST создаёт публичный контекст с указанным isPublic', async () => {
    const { user, token } = await login(ROLES.USER);

    const response = await request(app)
      .post('/contexts')
      .set(authHeader(token))
      .send({ name: '@Публичное_место', isPublic: true });

    expect(response.status).toBe(201);
    expect(response.body.isPublic).toBe(true);
    expect(response.body.ownerId).toBe(user.id);
  });

  test('POST /contexts: без токена 401', async () => {
    const response = await request(app).post('/contexts').send({ name: '@Аноним' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });

  test('POST: имя без @ даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).post('/contexts').set(authHeader(token)).send({ name: 'Офис' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('name');
  });

  test('POST: короткое имя даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).post('/contexts').set(authHeader(token)).send({ name: '@' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('POST: имя длиннее 50 даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app)
      .post('/contexts')
      .set(authHeader(token))
      .send({ name: `@${'д'.repeat(60)}` });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('POST: неизвестное поле даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app)
      .post('/contexts')
      .set(authHeader(token))
      .send({ name: '@С_лишним', ownerId: 1 });
    expect(response.status).toBe(400);
    expect(response.body.error.details.map((detail) => detail.field)).toContain('ownerId');
  });

  test('POST: дубликат имени у того же владельца даёт 409 CONFLICT', async () => {
    const { token } = await login(ROLES.USER);
    const first = await request(app).post('/contexts').set(authHeader(token)).send({ name: '@Дубликат' });
    expect(first.status).toBe(201);

    const second = await request(app).post('/contexts').set(authHeader(token)).send({ name: '@Дубликат' });

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('CONFLICT');
  });
});

describe('GET /contexts/:id', () => {
  test('владелец читает свой контекст', async () => {
    const { user, token } = await login(ROLES.USER);
    const context = await createContext(user.id, { name: '@Мой' });

    const response = await request(app).get(`/contexts/${context.id}`).set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(context.id);
    expect(response.body.name).toBe('@Мой');
    expect(response.body.ownerId).toBe(user.id);
  });

  test('moderator и admin читают чужой контекст', async () => {
    const owner = await createUser(ROLES.USER);
    const context = await createContext(owner.id, { name: '@Чужой' });

    for (const role of [ROLES.MODERATOR, ROLES.ADMIN]) {
      const { token } = await login(role);
      const response = await request(app).get(`/contexts/${context.id}`).set(authHeader(token));
      expect(response.status).toBe(200);
      expect(response.body.id).toBe(context.id);
      expect(response.body.name).toBe('@Чужой');
    }
  });

  test('GET: чужой контекст для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const context = await createContext(owner.id);
    const { token } = await login(ROLES.USER);

    const response = await request(app).get(`/contexts/${context.id}`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('GET: несуществующий контекст даёт 404', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/contexts/999999999').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('GET: нечисловой id даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).get('/contexts/not-a-number').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('id');
  });

  test('GET /contexts/:id: без токена 401', async () => {
    const response = await request(app).get('/contexts/1');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});

describe('PATCH /contexts/:id', () => {
  test('PATCH переименовывает контекст', async () => {
    const { user, token } = await login(ROLES.USER);
    const context = await createContext(user.id, { name: '@Старое' });

    const response = await request(app)
      .patch(`/contexts/${context.id}`)
      .set(authHeader(token))
      .send({ name: '@Новое' });

    expect(response.status).toBe(200);
    expect(response.body.name).toBe('@Новое');
    expect(response.body.isPublic).toBe(false);
  });

  test('PATCH переключает публичность', async () => {
    const { user, token } = await login(ROLES.USER);
    const context = await createContext(user.id);

    const response = await request(app)
      .patch(`/contexts/${context.id}`)
      .set(authHeader(token))
      .send({ isPublic: true });

    expect(response.status).toBe(200);
    expect(response.body.isPublic).toBe(true);
  });

  test('PATCH: чужой контекст для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const context = await createContext(owner.id);
    const { token } = await login(ROLES.USER);

    const response = await request(app)
      .patch(`/contexts/${context.id}`)
      .set(authHeader(token))
      .send({ name: '@Захват' });

    expectForeignResource(response);
  });

  test('PATCH: чужой контекст для moderator даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const context = await createContext(owner.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app)
      .patch(`/contexts/${context.id}`)
      .set(authHeader(token))
      .send({ name: '@Захват' });

    expectForeignResource(response);
  });

  test('PATCH: несуществующий контекст даёт 404', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).patch('/contexts/999999999').set(authHeader(token)).send({ name: '@Новое' });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('PATCH: пустое тело даёт 400', async () => {
    const { user, token } = await login(ROLES.USER);
    const context = await createContext(user.id);

    const response = await request(app).patch(`/contexts/${context.id}`).set(authHeader(token)).send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('PATCH: неизвестное поле даёт 400', async () => {
    const { user, token } = await login(ROLES.USER);
    const context = await createContext(user.id);

    const response = await request(app)
      .patch(`/contexts/${context.id}`)
      .set(authHeader(token))
      .send({ ownerId: user.id });

    expect(response.status).toBe(400);
    expect(response.body.error.details.map((detail) => detail.field)).toContain('ownerId');
  });

  test('PATCH: переименование в существующее имя даёт 409 CONFLICT', async () => {
    const { user, token } = await login(ROLES.USER);
    await createContext(user.id, { name: '@Занято' });
    const context = await createContext(user.id, { name: '@Свободно' });

    const response = await request(app)
      .patch(`/contexts/${context.id}`)
      .set(authHeader(token))
      .send({ name: '@Занято' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  test('PATCH /contexts/:id: без токена 401', async () => {
    const response = await request(app).patch('/contexts/1').send({ name: '@Аноним' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });
});

describe('DELETE /contexts/:id', () => {
  test('DELETE удаляет свой контекст', async () => {
    const { user, token } = await login(ROLES.USER);
    const context = await createContext(user.id);

    const response = await request(app).delete(`/contexts/${context.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    expect(await Context.findByPk(context.id)).toBeNull();
  });

  test('DELETE: admin удаляет чужой контекст', async () => {
    const owner = await createUser(ROLES.USER);
    const context = await createContext(owner.id);
    const { token } = await login(ROLES.ADMIN);

    const response = await request(app).delete(`/contexts/${context.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    expect(await Context.findByPk(context.id)).toBeNull();
  });

  test('DELETE: чужой контекст для user даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const context = await createContext(owner.id);
    const { token } = await login(ROLES.USER);

    const response = await request(app).delete(`/contexts/${context.id}`).set(authHeader(token));

    expectForeignResource(response);
    expect(await Context.findByPk(context.id)).not.toBeNull();
  });

  test('DELETE: чужой контекст для moderator даёт 403 FOREIGN_RESOURCE', async () => {
    const owner = await createUser(ROLES.USER);
    const context = await createContext(owner.id);
    const { token } = await login(ROLES.MODERATOR);

    const response = await request(app).delete(`/contexts/${context.id}`).set(authHeader(token));

    expectForeignResource(response);
  });

  test('DELETE: несуществующий контекст даёт 404', async () => {
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app).delete('/contexts/999999999').set(authHeader(token));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  test('DELETE: нечисловой id даёт 400', async () => {
    const { token } = await login(ROLES.ADMIN);
    const response = await request(app).delete('/contexts/not-a-number').set(authHeader(token));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('DELETE /contexts/:id: без токена 401', async () => {
    const response = await request(app).delete('/contexts/1');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_MISSING');
  });

  test('после удаления контекста у задач contextId становится null', async () => {
    const { user, token } = await login(ROLES.USER);
    const context = await createContext(user.id);
    const task = await createTask(user.id, { contextId: context.id });

    const response = await request(app).delete(`/contexts/${context.id}`).set(authHeader(token));

    expect(response.status).toBe(204);
    const reloaded = await Task.findByPk(task.id);
    expect(reloaded.contextId).toBeNull();
  });
});
