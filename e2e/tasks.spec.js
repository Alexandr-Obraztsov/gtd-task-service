// Сценарии работы с задачами: быстрое добавление, создание через форму,
// редактирование, отметка «готово» и возврат в прежний статус, поиск,
// фильтры (статус, контекст, проект), пагинация, отметка просрочки,
// удаление администратором и подтверждение удаления (отмена и согласие).
// Локаторы — только по data-testid (getByTestId).
const { test, expect } = require('@playwright/test');
const {
  createTestUser,
  createTaskViaApi,
  updateTaskViaApi,
  createContextViaApi,
  createProjectViaApi,
  getTaskViaApi,
  listTasksViaApi,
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
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('До правки') });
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

  test('отметка «готово» и возврат возвращают прежний статус', async ({ page, request }) => {
    const user = await createTestUser(request, 'done');
    // Статус «Следующие»: после снятия «готово» задача должна вернуться в него.
    const task = await createTaskViaApi(request, user, { status: 'next' });
    await loginViaUi(page, user.email, user.password);

    const toggle = page.getByTestId('task-item-toggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).not.toBeChecked();

    await toggle.click();
    await expect(toggle).toBeChecked();
    const doneState = await getTaskViaApi(request, user, task.id);
    expect(doneState.status).toBe('done');
    expect(doneState.previousStatus).toBe('next');
    expect(doneState.completedAt).toBeTruthy();

    await toggle.click();
    await expect(toggle).not.toBeChecked();
    const restored = await getTaskViaApi(request, user, task.id);
    expect(restored.status).toBe('next');
    expect(restored.previousStatus).toBe('next');
    expect(restored.completedAt).toBeNull();
  });

  test('поиск оставляет только совпадающие задачи', async ({ page, request }) => {
    const user = await createTestUser(request, 'search');
    await createTaskViaApi(request, user, { title: uniqueTitle('Поиск альфа') });
    await createTaskViaApi(request, user, { title: uniqueTitle('Поиск бета') });
    await createTaskViaApi(request, user, { title: uniqueTitle('Совсем другое') });
    await loginViaUi(page, user.email, user.password);

    await page.getByTestId('tasks-search-input').fill('альфа');

    await expect(taskLink(page, 'Поиск альфа').first()).toBeVisible();
    await expect(taskLink(page, 'Совсем другое')).toBeHidden();
    await expect(taskLink(page, 'Поиск бета')).toBeHidden();
  });

  test('фильтр статуса показывает только выбранный статус', async ({ page, request }) => {
    const user = await createTestUser(request, 'filter');
    const task = await createTaskViaApi(request, user);
    // Задача переводится в «готово» напрямую на сервере: фильтр проверяет отображение.
    await updateTaskViaApi(request, user, task.id, { status: 'done' });
    await loginViaUi(page, user.email, user.password);

    await page.getByTestId('tasks-status-filter').selectOption('done');
    await expect(taskLink(page, task.title)).toBeVisible();

    await page.getByTestId('tasks-status-filter').selectOption('inbox');
    await expect(taskLink(page, task.title)).toBeHidden();
  });

  test('фильтр по контексту оставляет задачи выбранного контекста', async ({ page, request }) => {
    const user = await createTestUser(request, 'ctx-filter');
    const context = await createContextViaApi(request, user);
    const withContext = await createTaskViaApi(request, user, { title: uniqueTitle('В контексте'), contextId: context.id });
    await createTaskViaApi(request, user, { title: uniqueTitle('Без контекста') });
    await loginViaUi(page, user.email, user.password);

    await expect(taskLink(page, withContext.title)).toBeVisible();

    await page.getByTestId('tasks-context-filter').selectOption({ label: context.name });

    await expect(taskLink(page, withContext.title)).toBeVisible();
    await expect(taskLink(page, 'Без контекста')).toBeHidden();
    await expect(page.getByTestId('tasks-status-filter')).toBeVisible(); // фильтры не сбросились
  });

  test('фильтр по проекту оставляет задачи выбранного проекта', async ({ page, request }) => {
    const user = await createTestUser(request, 'proj-filter');
    const project = await createProjectViaApi(request, user);
    const inProject = await createTaskViaApi(request, user, { title: uniqueTitle('В проекте'), projectId: project.id });
    await createTaskViaApi(request, user, { title: uniqueTitle('Вне проекта') });
    await loginViaUi(page, user.email, user.password);

    await expect(taskLink(page, inProject.title)).toBeVisible();

    await page.getByTestId('tasks-project-filter').selectOption({ label: project.name });

    await expect(taskLink(page, inProject.title)).toBeVisible();
    await expect(taskLink(page, 'Вне проекта')).toBeHidden();
  });

  test('пагинация листает страницы по 20 задач', async ({ page, request }) => {
    const user = await createTestUser(request, 'pager');
    for (let index = 0; index < 21; index += 1) {
      await createTaskViaApi(request, user, { title: uniqueTitle(`Страничная ${index + 1}`) });
    }
    await loginViaUi(page, user.email, user.password);

    // Первая страница: 20 строк из 21.
    await expect(page.getByTestId('task-item-title')).toHaveCount(20);
    await expect(page.getByTestId('tasks-pager-prev')).toBeDisabled();

    await page.getByTestId('tasks-pager-next').click();
    await expect(page.getByTestId('task-item-title')).toHaveCount(1);
    // Нумерация страниц в клиенте с нуля: вторая страница — page=1.
    await expect(page).toHaveURL(/page=1/);
    await expect(page.getByTestId('tasks-pager-next')).toBeDisabled();

    await page.getByTestId('tasks-pager-prev').click();
    await expect(page.getByTestId('task-item-title')).toHaveCount(20);
    await expect(page).not.toHaveURL(/page=/);
  });

  test('просроченная задача помечается в списке и в карточке', async ({ page, request }) => {
    const user = await createTestUser(request, 'overdue');
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Просрочка'), dueDate: yesterday });
    await loginViaUi(page, user.email, user.password);

    await expect(taskLink(page, task.title)).toBeVisible();
    await expect(page.getByTestId('task-item-overdue')).toBeVisible();
    await expect(page.getByTestId('task-item-overdue')).toContainText('Просрочено');

    await taskLink(page, task.title).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
    await expect(page.getByTestId('task-details-overdue')).toBeVisible();
  });

  test('подтверждение удаления можно отменить — задача остаётся', async ({ page, request }) => {
    const user = await createTestUser(request, 'cancel-del');
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Отменённое удаление') });
    const { admin } = seededAccounts();
    await loginViaUi(page, admin.email, admin.password);

    await page.getByTestId('tasks-search-input').fill(task.title);
    await expect(taskLink(page, task.title).first()).toBeVisible();

    await page.getByTestId('task-item-delete').click();
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await page.getByTestId('confirm-cancel').click();
    await expect(page.getByTestId('confirm-dialog')).toBeHidden();

    await expect(taskLink(page, task.title)).toBeVisible();
    const stillThere = await listTasksViaApi(request, admin, `?q=${encodeURIComponent(task.title)}`);
    expect(stillThere.total).toBe(1);
  });

  test('администратор удаляет задачу пользователя', async ({ page, request }) => {
    const owner = await createTestUser(request, 'victim');
    const task = await createTaskViaApi(request, owner, { title: uniqueTitle('Удаляемая') });
    const { admin } = seededAccounts();
    await loginViaUi(page, admin.email, admin.password);

    // Поиск по уникальному названию оставляет в списке одну строку.
    await page.getByTestId('tasks-search-input').fill(task.title);
    await expect(taskLink(page, task.title).first()).toBeVisible();
    await expect(page.getByTestId('task-item-delete')).toHaveCount(1);

    await page.getByTestId('task-item-delete').click();
    // Подтверждение разрушительного действия обязательно: диалог уже открыт.
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await page.getByTestId('confirm-ok').click();

    await expect(taskLink(page, task.title)).toBeHidden();
    const remaining = await listTasksViaApi(request, admin, `?q=${encodeURIComponent(task.title)}`);
    expect(remaining.total).toBe(0);
  });
});
