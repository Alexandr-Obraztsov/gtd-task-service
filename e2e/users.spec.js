// Сценарии пользователей: страница доступна moderator и admin, роли user
// показывается «Недостаточно прав»; модератор видит список без управления;
// администратор меняет роль и удаляет пользователя (с подтверждением);
// фильтр по роли. Локаторы — только по data-testid (getByTestId).
const { test, expect } = require('@playwright/test');
const { createTestUser, listUsersViaApi, loginViaUi, seededAccounts } = require('./helpers');

async function openUsers(page) {
  await page.getByTestId('layout-nav-users').click();
  await expect(page.getByTestId('users-root')).toBeVisible();
}

// Открывает страницу списка, на которой находится строка пользователя:
// GET /users сортирует по id ASC по 20 на страницу, поэтому номер страницы
// считается по позиции пользователя в полном списке.
async function openPageWithUser(page, request, admin, userId) {
  const list = await listUsersViaApi(request, admin, '?limit=100');
  expect(list.total).toBeLessThanOrEqual(100);
  const index = list.items.findIndex((row) => row.id === userId);
  expect(index).toBeGreaterThanOrEqual(0);
  for (let step = 0; step < Math.floor(index / 20); step += 1) {
    await page.getByTestId('users-pager-next').click();
  }
  await expect(page.getByTestId(`users-row-${userId}`)).toBeVisible();
}

test.describe('Пользователи', () => {
  test('роли user страница недоступна: «Недостаточно прав»', async ({ page }) => {
    const { user } = seededAccounts();
    await loginViaUi(page, user.email, user.password);

    await expect(page.getByTestId('layout-nav-users')).toBeHidden();
    await page.goto('/users');

    await expect(page.getByTestId('forbidden-root')).toBeVisible();
    await page.getByTestId('forbidden-tasks-link').click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.getByTestId('tasks-quick-add-form')).toBeVisible();
  });

  test('модератор видит список пользователей без управления', async ({ page, request }) => {
    const { moderator, user } = seededAccounts();
    await loginViaUi(page, moderator.email, moderator.password);
    await openUsers(page);

    await expect(page.getByTestId('users-list')).toBeVisible();
    // SEED_* не содержит id: учётную запись стенда находим через API.
    const list = await listUsersViaApi(request, moderator, '?role=user&limit=100');
    const seededUser = list.items.find((row) => row.email === user.email);
    expect(seededUser).toBeTruthy();

    // Фильтр по роли оставляет обычных пользователей.
    await page.getByTestId('users-role-filter').selectOption('user');
    const row = page.getByTestId(`users-row-${seededUser.id}`);
    await expect(row).toBeVisible();

    // Модератору недоступны смена роли и удаление.
    await expect(page.getByTestId(`users-role-select-${seededUser.id}`)).toHaveCount(0);
    await expect(page.getByTestId(`users-delete-${seededUser.id}`)).toHaveCount(0);
  });

  test('администратор меняет роль пользователя', async ({ page, request }) => {
    const { admin } = seededAccounts();
    const target = await createTestUser(request, 'role-target');
    await loginViaUi(page, admin.email, admin.password);
    await openUsers(page);
    await openPageWithUser(page, request, admin, target.user.id);

    await page.getByTestId(`users-role-select-${target.user.id}`).selectOption('moderator');
    await page.getByTestId(`users-role-submit-${target.user.id}`).click();

    await expect(page.getByTestId('users-success')).toBeVisible();
    await expect(page.getByTestId('users-success')).toContainText(target.email);
    // Список перечитан с сервера: строка показывает новую роль.
    await expect(page.getByTestId(`users-row-${target.user.id}`)).toContainText('Модератор');

    const list = await listUsersViaApi(request, admin, `?limit=100`);
    const changed = list.items.find((row) => row.id === target.user.id);
    expect(changed.role).toBe('moderator');
  });

  test('администратор удаляет пользователя с подтверждением', async ({ page, request }) => {
    const { admin } = seededAccounts();
    const target = await createTestUser(request, 'delete-target');
    await loginViaUi(page, admin.email, admin.password);
    await openUsers(page);
    await openPageWithUser(page, request, admin, target.user.id);

    await page.getByTestId(`users-delete-${target.user.id}`).click();
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await page.getByTestId('confirm-cancel').click();
    await expect(page.getByTestId('confirm-dialog')).toBeHidden();
    await expect(page.getByTestId(`users-row-${target.user.id}`)).toBeVisible();

    await page.getByTestId(`users-delete-${target.user.id}`).click();
    await page.getByTestId('confirm-ok').click();

    await expect(page.getByTestId('users-success')).toContainText(`Пользователь ${target.email} удалён`);
    await expect(page.getByTestId(`users-row-${target.user.id}`)).toHaveCount(0);

    const list = await listUsersViaApi(request, admin, '?limit=100');
    expect(list.items.find((row) => row.id === target.user.id)).toBeUndefined();
  });
});
