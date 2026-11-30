const request = require('supertest');
const createApp = require('../src/app');
const { RefreshToken, User } = require('../src/models');
const { prepareDatabase, cleanupDatabase, closeDatabase, createUser, TEST_PASSWORD } = require('./helpers/db');
const { signRefreshToken, hashToken } = require('../src/utils/tokens');

// Маршрут | случаи (код ответа) | названия тестов
// POST /auth/login | 423 ACCOUNT_LOCKED (после 5 неудачных попыток; верный пароль тоже отклоняется с Retry-After), 200 (после снятия блокировки вход восстанавливается, failedAttempts сброшен), 200 (refresh-cookie содержит SameSite по умолчанию Strict) | «после 5 неудачных попыток вход блокируется 423 ACCOUNT_LOCKED», «заблокированный аккаунт отклоняет и верный пароль с Retry-After», «после истечения блокировки вход восстанавливается и сбрасывает счётчик», «login ставит refresh-cookie с SameSite=Strict по умолчанию (COOKIE_SAMESITE)»
// POST /auth/refresh | 200 (ротация: новая пара токенов, старый refresh отозван с replacedByHash, cookie обновлён), 401 REFRESH_TOKEN_MISSING (без cookie), 401 REFRESH_TOKEN_INVALID (мусор в cookie), 401 (валидно подписанный, но неизвестный токен), 400 (лишнее тело), 401 + отзыв всех сессий при повторном использовании старого токена | «refresh выдаёт новую пару токенов и отзывает старый refresh с replacedByHash», «refresh без cookie даёт 401 REFRESH_TOKEN_MISSING и сбрасывает cookie», «refresh с мусорным cookie даёт 401 REFRESH_TOKEN_INVALID», «refresh с валидно подписанным, но неизвестным токеном даёт 401», «refresh с лишним телом даёт 400», «повторное использование старого refresh даёт 401 и отзывает все сессии пользователя»
// POST /auth/logout | 204 (refresh-токен отозван, cookie сброшен; эффект: refresh после logout даёт 401), 204 без cookie (идемпотентно, ничего не ломает), 400 (битый JSON), 400 (лишнее поле в теле), 415 (не-JSON Content-Type) | «logout отзывает refresh-токен и сбрасывает cookie», «refresh после logout даёт 401 REFRESH_TOKEN_INVALID», «logout без cookie даёт 204», «logout с битым JSON даёт 400», «logout с лишним полем тела даёт 400», «logout с не-JSON Content-Type даёт 415»

const app = createApp();

beforeAll(prepareDatabase);
afterAll(async () => {
  await cleanupDatabase();
  await closeDatabase();
});

async function loginAndGetCookie(email, password) {
  const response = await request(app).post('/auth/login').send({ email, password });
  expect(response.status).toBe(200);
  const cookie = response.headers['set-cookie'][0];
  return { response, cookie, refreshToken: /refreshToken=([^;]+)/.exec(cookie)[1] };
}

function refreshRequest(cookie) {
  const requestBuilder = request(app).post('/auth/refresh');
  if (cookie) {
    requestBuilder.set('Cookie', cookie);
  }
  return requestBuilder.send();
}

describe('POST /auth/refresh — ротация токенов', () => {
  test('refresh выдаёт новую пару токенов и отзывает старый refresh с replacedByHash', async () => {
    const user = await createUser();
    const { cookie, refreshToken } = await loginAndGetCookie(user.email, user.password);

    const response = await refreshRequest(cookie);

    expect(response.status).toBe(200);
    expect(response.body.tokenType).toBe('Bearer');
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.user.id).toBe(user.id);
    const newCookie = response.headers['set-cookie'][0];
    const newRefreshToken = /refreshToken=([^;]+)/.exec(newCookie)[1];
    expect(newRefreshToken).not.toBe(refreshToken);

    const revoked = await RefreshToken.findOne({ where: { tokenHash: hashToken(refreshToken) } });
    expect(revoked.revokedAt).not.toBeNull();
    expect(revoked.replacedByHash).toBe(hashToken(newRefreshToken));
    const issued = await RefreshToken.findOne({ where: { tokenHash: hashToken(newRefreshToken) } });
    expect(issued.revokedAt).toBeNull();
  });

  test('refresh без cookie даёт 401 REFRESH_TOKEN_MISSING и сбрасывает cookie', async () => {
    const response = await refreshRequest(null);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('REFRESH_TOKEN_MISSING');
    const setCookie = response.headers['set-cookie'].join(';');
    expect(setCookie).toMatch(/refreshToken=/);
    expect(setCookie).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });

  test('refresh с мусорным cookie даёт 401 REFRESH_TOKEN_INVALID', async () => {
    const response = await refreshRequest('refreshToken=not-a-jwt');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });

  test('refresh с валидно подписанным, но неизвестным токеном даёт 401', async () => {
    const forged = signRefreshToken(999999999);
    const response = await refreshRequest(`refreshToken=${forged}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });

  test('refresh с лишним телом даёт 400', async () => {
    const user = await createUser();
    const { cookie } = await loginAndGetCookie(user.email, user.password);

    const response = await request(app).post('/auth/refresh').set('Cookie', cookie).send({ token: 'лишнее' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('повторное использование старого refresh даёт 401 и отзывает все сессии пользователя', async () => {
    const user = await createUser();
    const first = await loginAndGetCookie(user.email, user.password);
    const second = await loginAndGetCookie(user.email, user.password);

    // Первая ротация: сессия 1 заменяет свой refresh.
    const rotated = await refreshRequest(first.cookie);
    expect(rotated.status).toBe(200);

    // Повторное использование уже ротированного токена сессии 1.
    const reuse = await refreshRequest(first.cookie);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('REFRESH_TOKEN_INVALID');

    // Отзыв всех сессий: у пользователя не осталось активных refresh-токенов,
    // включая не ротированную сессию 2.
    const active = await RefreshToken.count({ where: { userId: user.id, revokedAt: null } });
    expect(active).toBe(0);

    const secondAttempt = await refreshRequest(second.cookie);
    expect(secondAttempt.status).toBe(401);
    expect(secondAttempt.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });
});

describe('POST /auth/logout', () => {
  test('logout отзывает refresh-токен и сбрасывает cookie', async () => {
    const user = await createUser();
    const { cookie, refreshToken } = await loginAndGetCookie(user.email, user.password);

    const response = await request(app).post('/auth/logout').set('Cookie', cookie).send();

    expect(response.status).toBe(204);
    const setCookie = response.headers['set-cookie'].join(';');
    expect(setCookie).toMatch(/refreshToken=/);
    expect(setCookie).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
    const stored = await RefreshToken.findOne({ where: { tokenHash: hashToken(refreshToken) } });
    expect(stored.revokedAt).not.toBeNull();
  });

  test('refresh после logout даёт 401 REFRESH_TOKEN_INVALID', async () => {
    const user = await createUser();
    const { cookie } = await loginAndGetCookie(user.email, user.password);
    const logout = await request(app).post('/auth/logout').set('Cookie', cookie).send();
    expect(logout.status).toBe(204);

    const response = await refreshRequest(cookie);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });

  test('logout без cookie даёт 204', async () => {
    const response = await request(app).post('/auth/logout').send();
    expect(response.status).toBe(204);
  });

  test('logout с битым JSON даёт 400', async () => {
    const response = await request(app)
      .post('/auth/logout')
      .set('Content-Type', 'application/json')
      .send('{"unexpected": ');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('logout с лишним полем тела даёт 400', async () => {
    const response = await request(app).post('/auth/logout').send({ everywhere: true });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('logout с не-JSON Content-Type даёт 415', async () => {
    const response = await request(app).post('/auth/logout').set('Content-Type', 'text/plain').send('bye');
    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });
});

describe('POST /auth/login — блокировка аккаунта', () => {
  test('после 5 неудачных попыток вход блокируется 423 ACCOUNT_LOCKED', async () => {
    const user = await createUser();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await request(app)
        .post('/auth/login')
        .send({ email: user.email, password: 'Wrong#Pass999' });
      expect(failed.status).toBe(401);
    }

    const response = await request(app).post('/auth/login').send({ email: user.email, password: 'Wrong#Pass999' });

    expect(response.status).toBe(423);
    expect(response.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  test('заблокированный аккаунт отклоняет и верный пароль с Retry-After', async () => {
    const user = await createUser();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app).post('/auth/login').send({ email: user.email, password: 'Wrong#Pass999' });
    }

    const response = await request(app).post('/auth/login').send({ email: user.email, password: user.password });

    expect(response.status).toBe(423);
    expect(response.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(Number.parseInt(response.headers['retry-after'], 10)).toBeGreaterThan(0);
  });

  test('после истечения блокировки вход восстанавливается и сбрасывает счётчик', async () => {
    const user = await createUser();
    const { id } = user;
    await User.update({ lockUntil: new Date(Date.now() - 1000) }, { where: { id } });

    const response = await request(app).post('/auth/login').send({ email: user.email, password: user.password });

    expect(response.status).toBe(200);
    const reloaded = await User.findByPk(id);
    expect(reloaded.failedAttempts).toBe(0);
    expect(reloaded.lockUntil).toBeNull();
  });

  test('login ставит refresh-cookie с SameSite=Strict по умолчанию (COOKIE_SAMESITE)', async () => {
    const user = await createUser();
    const { response } = await loginAndGetCookie(user.email, TEST_PASSWORD);

    const setCookie = response.headers['set-cookie'].join(';');
    expect(setCookie).toMatch(/SameSite=Strict/i);
    expect(setCookie).toMatch(/Path=\/auth/i);
  });
});
