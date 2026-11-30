// Дымовые сценарии работы с задачами: быстрое добавление, создание через форму,
// редактирование, отметка «готово» и возврат, поиск, фильтр статуса,
// удаление администратором. Локаторы — только по data-testid (getByTestId).
const { test, expect } = require('@playwright/test');
const {
  createTestUser,
  createTaskViaApi,
  updateTaskViaApi,
  loginViaUi,
  seededAccounts,
  uniqueTitle,
} = require('./helpers');

// Задача в списке по названию: ссылка каждой строки имеет data-testid="task-item-title".
function taskLink(page, title) {
  return page.getByTestId('task-item-title').filter({ hasText: title });
}

test.describe('Задачи', () => {
  test('быстрое добавление появляется в списке', async ({ page, request }) => {
    const user = await createTestUser(request, 'quick');
    await loginViaUi(page, user.email, user.password);

    const title = uniqueTitle('Быстрая задача');
    await page.getByTestId('tasks-quick-add-input').fill(title);
    await page.getByTestId('tasks-quick-add-submit').click();

    await expect(taskLink(page, title)).toBeVisible();
  });

  test('создание через форму открывает карточку задачи', async ({ page, request }) => {
    const user = await createTestUser(request, 'form');
    await loginViaUi(page, user.email, user.password);

    const title = uniqueTitle('Задача из формы');
    await page.getByTestId('tasks-new-task-link').click();
    await expect(page).toHaveURL(/\/tasks\/new$/);
    await page.getByTestId('task-form-title').fill(title);
    await page.getByTestId('task-form-notes').fill('Заметка сквозного теста');
    await page.getByTestId('task-form-submit').click();

    // После сохранения клиент открывает карточку созданной задачи.
    await expect(page).toHaveURL(/\/tasks\/\d+$/);
    await page.getByTestId('task-details-back').click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(taskLink(page, title)).toBeVisible();
  });

  test('редактирование меняет название задачи', async ({ page, request }) => {
    const user = await createTestUser(request, 'edit');
    const task = await createTaskViaApi(request, user.accessToken, { title: uniqueTitle('До правки') });
    await loginViaUi(page, user.email, user.password);

    await taskLink(page, task.title).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
    await page.getByTestId('task-details-edit').click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}/edit$`));

    const newTitle = uniqueTitle('После правки');
    await page.getByTestId('task-form-title').fill(newTitle);
    await page.getByTestId('task-form-submit').click();

    await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
    await page.getByTestId('task-details-back').click();
    await expect(taskLink(page, newTitle)).toBeVisible();
    await expect(taskLink(page, task.title)).toBeHidden();
  });

  test('отметка «готово» и возврат в прежний статус', async ({ page, request }) => {
    const user = await createTestUser(request, 'done');
    await createTaskViaApi(request, user.accessToken);
    await loginViaUi(page, user.email, user.password);

    const toggle = page.getByTestId('task-item-toggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).not.toBeChecked();

    await toggle.click();
    await expect(toggle).toBeChecked();

    await toggle.click();
    await expect(toggle).not.toBeChecked();
  });

  test('поиск оставляет только совпадающие задачи', async ({ page, request }) => {
    const user = await createTestUser(request, 'search');
    await createTaskViaApi(request, user.accessToken, { title: uniqueTitle('Поиск альфа') });
    await createTaskViaApi(request, user.accessToken, { title: uniqueTitle('Поиск бета') });
    await createTaskViaApi(request, user.accessToken, { title: uniqueTitle('Совсем другое') });
    await loginViaUi(page, user.email, user.password);

    await page.getByTestId('tasks-search-input').fill('альфа');

    await expect(taskLink(page, 'Поиск альфа').first()).toBeVisible();
    await expect(taskLink(page, 'Совсем другое')).toBeHidden();
    await expect(taskLink(page, 'Поиск бета')).toBeHidden();
  });

  test('фильтр статуса показывает только выбранный статус', async ({ page, request }) => {
    const user = await createTestUser(request, 'filter');
    const task = await createTaskViaApi(request, user.accessToken);
    // Задача переводится в «готово» напрямую на сервере: фильтр проверяет отображение.
    await updateTaskViaApi(request, user.accessToken, task.id, { status: 'done' });
    await loginViaUi(page, user.email, user.password);

    await page.getByTestId('tasks-status-filter').selectOption('done');
    await expect(taskLink(page, task.title)).toBeVisible();

    await page.getByTestId('tasks-status-filter').selectOption('inbox');
    await expect(taskLink(page, task.title)).toBeHidden();
  });

  test('администратор удаляет задачу пользователя', async ({ page, request }) => {
    const owner = await createTestUser(request, 'victim');
    const task = await createTaskViaApi(request, owner.accessToken, { title: uniqueTitle('Удаляемая') });
    const { admin } = seededAccounts();
    await loginViaUi(page, admin.email, admin.password);

    // Поиск по уникальному названию оставляет в списке одну строку.
    await page.getByTestId('tasks-search-input').fill(task.title);
    await expect(taskLink(page, task.title).first()).toBeVisible();
    await expect(page.getByTestId('task-item-delete')).toHaveCount(1);

    await page.getByTestId('task-item-delete').click();
    // Подтверждение разрушительного действия (если клиент использует ConfirmDialog).
    const confirmOk = page.getByTestId('confirm-ok');
    if (await confirmOk.isVisible().catch(() => false)) {
      await confirmOk.click();
    }

    await expect(taskLink(page, task.title)).toBeHidden();
  });
});
