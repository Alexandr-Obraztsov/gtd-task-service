const { loadFresh } = require('./helpers/loadFresh');

const COOKIE_MODULE = require.resolve('../src/utils/refreshCookie');

function captureCookie(overrides) {
  const { setRefreshCookie } = loadFresh(COOKIE_MODULE, overrides);
  let captured;
  setRefreshCookie({ cookie: (name, value, options) => { captured = { name, value, options }; } }, 'token');
  return captured.options;
}

describe('Параметры refresh-cookie', () => {
  test('по умолчанию cookie SameSite=Strict, Secure выключен вне production', () => {
    const options = captureCookie({});
    expect(options.sameSite).toBe('strict');
    expect(options.secure).toBe(false);
    expect(options.httpOnly).toBe(true);
    expect(options.path).toBe('/auth');
  });

  test('production: Secure включён автоматически', () => {
    const options = captureCookie({ NODE_ENV: 'production' });
    expect(options.secure).toBe(true);
    expect(options.sameSite).toBe('strict');
  });

  test('COOKIE_SAMESITE=none (разные домены): SameSite=None и обязательно Secure', () => {
    const options = captureCookie({ NODE_ENV: 'production', COOKIE_SAMESITE: 'none' });
    expect(options.sameSite).toBe('none');
    expect(options.secure).toBe(true);
    expect(options.httpOnly).toBe(true);
  });

  test('COOKIE_SAMESITE=none вне production всё равно ставит Secure', () => {
    const options = captureCookie({ COOKIE_SAMESITE: 'none' });
    expect(options.secure).toBe(true);
  });

  test('COOKIE_SAMESITE=lax (один домен, переходы по ссылке): SameSite=Lax без Secure', () => {
    const options = captureCookie({ COOKIE_SAMESITE: 'lax' });
    expect(options.sameSite).toBe('lax');
    expect(options.secure).toBe(false);
    expect(options.httpOnly).toBe(true);
  });

  test('недопустимое значение COOKIE_SAMESITE отвергается при старте', () => {
    expect(() => captureCookie({ COOKIE_SAMESITE: 'whatever' })).toThrow(/COOKIE_SAMESITE/);
  });
});
