const request = require('supertest');
const createApp = require('../src/app');
const { User } = require('../src/models');
const { prepareDatabase, cleanupDatabase, closeDatabase, createUser, authHeader } = require('./helpers/db');
const { ROLES } = require('../src/utils/roles');

// Маршрут | случаи (код ответа) | названия тестов
// PATCH /auth/me | 200 (переключение emailNotifications в false и в true, публичное представление пользователя), 401, 400 (нет обязательного поля, не boolean, неизвестное поле) | «PATCH меняет emailNotifications и отдаёт публичного пользователя», «PATCH переключает emailNotifications обратно в true», «PATCH /auth/me: без токена 401», «PATCH без поля emailNotifications даёт 400», «PATCH с не-boolean значением даёт 400», «PATCH с неизвестным полем даёт 400»
// GET /auth/me | 200 (содержит emailNotifications после PATCH), 400 (любой query-параметр: схема источника обязана быть пустой) | «GET /auth/me содержит emailNotifications после PATCH», «GET /auth/me: лишний query-параметр даёт 400»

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

describe('PATCH /auth/me — предпочтения уведомлений', () => {
  test('PATCH меняет emailNotifications и отдаёт публичного пользователя', async () => {
    const { user, token } = await login(ROLES.USER);

    const response = await request(app)
      .patch('/auth/me')
      .set(authHeader(token))
      .send({ emailNotifications: false });

    expect(response.status).toBe(200);
    expect(response.body.user).toEqual({
      id: user.id,
      email: user.email,
      role: ROLES.USER,
      emailNotifications: false,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    const stored = await User.findByPk(user.id);
    expect(stored.emailNotifications).toBe(false);
  });

  test('PATCH переключает emailNotifications обратно в true', async () => {
    const { user, token } = await login(ROLES.USER);
    await request(app).patch('/auth/me').set(authHeader(token)).send({ emailNotifications: false });

    const response = await request(app).patch('/auth/me').set(authHeader(token)).send({ emailNotifications: true });

    expect(response.status).toBe(200);
    expect(response.body.user.emailNotifications).toBe(true);
    const stored = await User.findByPk(user.id);
    expect(stored.emailNotifications).toBe(true);
  });

  test('PATCH /auth/me: без токена 401', async () => {
    const response = await request(app).patch('/auth/me').send({ emailNotifications: false });
    expect(response.status).toBe(401);
  });

  test('PATCH без поля emailNotifications даёт 400 VALIDATION_ERROR', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app).patch('/auth/me').set(authHeader(token)).send({});
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('emailNotifications');
  });

  test('PATCH с не-boolean значением даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app)
      .patch('/auth/me')
      .set(authHeader(token))
      .send({ emailNotifications: 'включено' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('emailNotifications');
  });

  test('PATCH с неизвестным полем даёт 400', async () => {
    const { token } = await login(ROLES.USER);
    const response = await request(app)
      .patch('/auth/me')
      .set(authHeader(token))
      .send({ emailNotifications: true, role: 'admin' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map((detail) => detail.field)).toContain('role');
  });
});

describe('GET /auth/me', () => {
  test('GET /auth/me содержит emailNotifications после PATCH', async () => {
    const { user, token } = await login(ROLES.USER);
    await request(app).patch('/auth/me').set(authHeader(token)).send({ emailNotifications: false });

    const response = await request(app).get('/auth/me').set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(user.id);
    expect(response.body.user.emailNotifications).toBe(false);
  });

  test('GET /auth/me: лишний query-параметр даёт 400', async () => {
    const { token } = await login(ROLES.USER);

    const response = await request(app).get('/auth/me?debug=1').set(authHeader(token));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
