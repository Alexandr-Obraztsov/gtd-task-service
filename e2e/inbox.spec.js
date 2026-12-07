// Сценарии разбора входящих: каждое действие строки — «Следующее», «Жду»
// (с отменой и пустой отправкой), «Запланировать», «Когда-нибудь», «Готово»,
// выбор проекта и контекста, удаление администратором, пагинация и пустое
// состояние. Результат каждого действия сверяется с API. Локаторы — только
// по data-testid (getByTestId).
const { test, expect } = require('@playwright/test');
const {
  createTestUser,
  createTaskViaApi,
  createContextViaApi,
  createProjectViaApi,
  listTasksViaApi,
  loginViaUi,
  seededAccounts,
  uniqueTitle,
} = require('./helpers');

// Строка входящей задачи по названию: data-testid="inbox-task-title".
function inboxRow(page, title) {
  return page.getByTestId('inbox-task-title').filter({ hasText: title });
}

// Элемент списка входящих с задачей: у строки нет собственного data-testid,
// поэтому поднимаемся от ссылки названия на один уровень (до <li>).
function inboxItem(page, title) {
  return inboxRow(page, title).locator('..');
}

// После успешного разбора задача уходит из списка входящих и меняет статус на сервере.
async function expectProcessed(page, request, user, title, expectedStatus) {
  await expect(inboxRow(page, title)).toBeHidden();
  const found = await listTasksViaApi(request, user, `?status=${expectedStatus}`);
  expect(found.items.map((item) => item.title)).toContain(title);
}

test.describe('Входящие', () => {
  test('действие «Следующее» переводит задачу в статус next', async ({ page, request }) => {
    const user = await createTestUser(request, 'inbox-next');
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Разобрать в следующие') });
    await loginViaUi(page, user.email, user.password);

    await page.getByTestId('layout-nav-inbox').click();
    await expect(inboxRow(page, task.title)).toBeVisible();
    await expect(page.getByTestId('layout-inbox-count')).toHaveText('1');

    await page.getByTestId('inbox-action-next').click();

    await expectProcessed(page, request, user, task.title, 'next');
    // Счётчик входящих в навигации обновляется без перезагрузки страницы.
    await expect(page.getByTestId('layout-inbox-count')).toBeHidden();
  });

  test('действие «Жду»: отмена, ошибка пустого поля, сохранение waitingFor', async ({ page, request }) => {
    const user = await createTestUser(request, 'inbox-waiting');
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Разобрать в ждущие') });
    await loginViaUi(page, user.email, user.password);
    await page.getByTestId('layout-nav-inbox').click();
    await expect(inboxRow(page, task.title)).toBeVisible();

    await page.getByTestId('inbox-action-waiting').click();
    await page.getByTestId('inbox-waiting-cancel').click();
    await expect(page.getByTestId('inbox-waiting-input')).toBeHidden();
    await expect(inboxRow(page, task.title)).toBeVisible();

    await page.getByTestId('inbox-action-waiting').click();
    await page.getByTestId('inbox-waiting-submit').click();
    await expect(page.getByTestId('inbox-action-error')).toBeVisible();
    await expect(page.getByTestId('inbox-action-error')).toContainText('Укажите');
    await expect(inboxRow(page, task.title)).toBeVisible();

    await page.getByTestId('inbox-waiting-input').fill('Иванова из снабжения');
    await page.getByTestId('inbox-waiting-submit').click();

    await expectProcessed(page, request, user, task.title, 'waiting');
    const found = await listTasksViaApi(request, user, '?status=waiting');
    const saved = found.items.find((item) => item.title === task.title);
    expect(saved.waitingFor).toBe('Иванова из снабжения');
  });

  test('действие «Запланировать»: отмена, ошибка пустого поля, сохранение срока', async ({ page, request }) => {
    const user = await createTestUser(request, 'inbox-schedule');
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Разобрать в запланированные') });
    await loginViaUi(page, user.email, user.password);
    await page.getByTestId('layout-nav-inbox').click();
    await expect(inboxRow(page, task.title)).toBeVisible();

    await page.getByTestId('inbox-action-schedule').click();
    await page.getByTestId('inbox-schedule-cancel').click();
    await expect(page.getByTestId('inbox-schedule-input')).toBeHidden();
    await expect(inboxRow(page, task.title)).toBeVisible();

    await page.getByTestId('inbox-action-schedule').click();
    await page.getByTestId('inbox-schedule-submit').click();
    await expect(page.getByTestId('inbox-action-error')).toContainText('Укажите срок');

    await page.getByTestId('inbox-schedule-input').fill('2030-05-01T10:00');
    await page.getByTestId('inbox-schedule-submit').click();

    await expectProcessed(page, request, user, task.title, 'scheduled');
    const found = await listTasksViaApi(request, user, '?status=scheduled');
    const saved = found.items.find((item) => item.title === task.title);
    expect(saved.dueDate).toBeTruthy();
  });

  test('действие «Когда-нибудь» переводит задачу в статус someday', async ({ page, request }) => {
    const user = await createTestUser(request, 'inbox-someday');
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Разобрать в когда-нибудь') });
    await loginViaUi(page, user.email, user.password);
    await page.getByTestId('layout-nav-inbox').click();
    await expect(inboxRow(page, task.title)).toBeVisible();

    await page.getByTestId('inbox-action-someday').click();

    await expectProcessed(page, request, user, task.title, 'someday');
  });

  test('действие «Готово» завершает задачу', async ({ page, request }) => {
    const user = await createTestUser(request, 'inbox-done');
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Разобрать в готовые') });
    await loginViaUi(page, user.email, user.password);
    await page.getByTestId('layout-nav-inbox').click();
    await expect(inboxRow(page, task.title)).toBeVisible();

    await page.getByTestId('inbox-action-done').click();

    await expectProcessed(page, request, user, task.title, 'done');
    const found = await listTasksViaApi(request, user, '?status=done');
    const saved = found.items.find((item) => item.title === task.title);
    expect(saved.completedAt).toBeTruthy();
  });

  test('выбор проекта в разборе присваивает задачу проекту', async ({ page, request }) => {
    const user = await createTestUser(request, 'inbox-project');
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Разобрать в проект') });
    const project = await createProjectViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await page.getByTestId('layout-nav-inbox').click();
    await expect(inboxRow(page, task.title)).toBeVisible();

    await page.getByTestId('inbox-action-project').selectOption({ label: project.name });

    // Разбор убирает задачу из входящих даже без смены статуса.
    await expect(inboxRow(page, task.title)).toBeHidden();
    const found = await listTasksViaApi(request, user, `?projectId=${project.id}`);
    expect(found.items.map((item) => item.title)).toContain(task.title);
    const stillInbox = await listTasksViaApi(request, user, '?status=inbox');
    expect(stillInbox.items.map((item) => item.title)).toContain(task.title);
  });

  test('выбор контекста в разборе присваивает контекст задаче', async ({ page, request }) => {
    const user = await createTestUser(request, 'inbox-context');
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Разобрать с контекстом') });
    const context = await createContextViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await page.getByTestId('layout-nav-inbox').click();
    await expect(inboxRow(page, task.title)).toBeVisible();

    await page.getByTestId('inbox-action-context').selectOption({ label: context.name });

    await expect(inboxRow(page, task.title)).toBeHidden();
    const found = await listTasksViaApi(request, user, `?contextId=${context.id}`);
    expect(found.items.map((item) => item.title)).toContain(task.title);
    const stillInbox = await listTasksViaApi(request, user, '?status=inbox');
    expect(stillInbox.items.map((item) => item.title)).toContain(task.title);
  });

  test('администратор удаляет входящую задачу через подтверждение', async ({ page, request }) => {
    const { admin } = seededAccounts();
    const task = await createTaskViaApi(request, admin, { title: uniqueTitle('Удаляемая из входящих') });
    await loginViaUi(page, admin.email, admin.password);
    await page.getByTestId('layout-nav-inbox').click();
    // Администратор видит входящие всех пользователей: проверяем строку по
    // уникальному названию, а не счётчику; действие — в строке этой задачи.
    await expect(inboxRow(page, task.title)).toBeVisible();

    await inboxItem(page, task.title).getByTestId('inbox-action-delete').click();
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await page.getByTestId('confirm-ok').click();

    await expect(inboxRow(page, task.title)).toBeHidden();
    const remaining = await listTasksViaApi(request, admin, `?q=${encodeURIComponent(task.title)}`);
    expect(remaining.total).toBe(0);
  });

  test('пагинация входящих листает страницы по 20 задач', async ({ page, request }) => {
    const user = await createTestUser(request, 'inbox-pager');
    for (let index = 0; index < 21; index += 1) {
      await createTaskViaApi(request, user, { title: uniqueTitle(`Входящая ${index + 1}`) });
    }
    await loginViaUi(page, user.email, user.password);
    await page.getByTestId('layout-nav-inbox').click();

    await expect(page.getByTestId('inbox-counter')).toContainText('21');
    await expect(page.getByTestId('inbox-task-title')).toHaveCount(20);
    await expect(page.getByTestId('inbox-pager-prev')).toBeDisabled();

    await page.getByTestId('inbox-pager-next').click();
    await expect(page.getByTestId('inbox-task-title')).toHaveCount(1);
    await expect(page.getByTestId('inbox-pager-next')).toBeDisabled();

    await page.getByTestId('inbox-pager-prev').click();
    await expect(page.getByTestId('inbox-task-title')).toHaveCount(20);
  });

  test('пустые входящие предлагают перейти к задачам', async ({ page, request }) => {
    const user = await createTestUser(request, 'inbox-empty');
    await loginViaUi(page, user.email, user.password);

    await page.getByTestId('layout-nav-inbox').click();
    await expect(page.getByTestId('inbox-counter')).toContainText('0');
    await page.getByTestId('inbox-empty-tasks-link').click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.getByTestId('tasks-quick-add-form')).toBeVisible();
  });
});
