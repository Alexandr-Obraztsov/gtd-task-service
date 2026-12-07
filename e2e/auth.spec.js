// Сценарии аутентификации: регистрация, выход, вход, неверный пароль,
// истечение сеанса. Локаторы — только по data-testid (getByTestId).
const { test, expect } = require('@playwright/test');
const { createTestUser, loginViaUi, seededAccounts, uniqueEmail, TEST_PASSWORD } = require('./helpers');

test.describe('Аутентификация', () => {
  test('регистрация приводит на список задач', async ({ page }) => {
    const email = uniqueEmail('register');

    await page.goto('/register');
    await page.getByTestId('register-email').fill(email);
    await page.getByTestId('register-password').fill(TEST_PASSWORD);
    await page.getByTestId('register-submit').click();

    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.getByTestId('tasks-quick-add-form')).toBeVisible();
    await expect(page.getByTestId('layout-logout')).toBeVisible();
  });

  test('выход возвращает на страницу входа', async ({ page, request }) => {
    const user = await createTestUser(request, 'logout');
    await loginViaUi(page, user.email, user.password);

    await page.getByTestId('layout-logout').click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-form')).toBeVisible();
    await expect(page.getByTestId('layout-nav-login')).toBeVisible();
  });

  test('вход под учётной записью стенда открывает список задач', async ({ page }) => {
    const { user } = seededAccounts();
    // Учётная запись существует после подготовки стенда; убедимся, что вход работает.
    await loginViaUi(page, user.email, user.password);
    await expect(page.getByTestId('tasks-quick-add-form')).toBeVisible();
    await expect(page.getByTestId('layout-nav-tasks')).toBeVisible();
  });

  test('вход с неверным паролем показывает сообщение об ошибке', async ({ page, request }) => {
    const user = await createTestUser(request, 'wrong-pass');

    await page.goto('/login');
    await page.getByTestId('login-email').fill(user.email);
    await page.getByTestId('login-password').fill('Неверный#Пароль1');
    await page.getByTestId('login-submit').click();

    // Баннер ошибки внутри формы входа.
    const alert = page.getByTestId('error-message');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('Неверный email или пароль');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('истечение сеанса возвращает на страницу входа с сообщением', async ({ page, request }) => {
    const user = await createTestUser(request, 'expired');
    await loginViaUi(page, user.email, user.password);

    // Refresh-cookie удаляется: после истечения access-токена (E2E_ACCESS_TTL_SECONDS
    // на стенде) обновить сеанс будет нечем. Переход по навигации клиентский —
    // restoreSession при полной перезагрузке страницы сам молча отправил бы на вход.
    await page.context().clearCookies();
    await page.waitForTimeout(6000);

    await page.getByTestId('layout-nav-inbox').click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-session-expired')).toBeVisible();
    await expect(page.getByTestId('login-form')).toBeVisible();
    await expect(page.getByTestId('layout-logout')).toBeHidden();
  });
});
