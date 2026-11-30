// Сценарии контекстов: создание (частного и публичного), переименование,
// переключение публичности, удаление с подтверждением, публичный каталог,
// «Добавить себе», повтор имени, переход к задачам контекста.
// Локаторы — только по data-testid (getByTestId) с фильтром по имени внутри строки.
const { test, expect } = require('@playwright/test');
const { createTestUser, createContextViaApi, loginViaUi, uniqueContextName } = require('./helpers');

// Строка «Мои контексты» по имени: data-testid="contexts-item".
function myContextItem(page, name) {
  return page.getByTestId('contexts-item').filter({ hasText: name });
}

function myContextName(page, name) {
  return myContextItem(page, name).getByTestId('contexts-item-name');
}

// Строка публичного каталога по имени: data-testid="contexts-public-item".
function publicContextItem(page, name) {
  return page.getByTestId('contexts-public-item').filter({ hasText: name });
}

function publicContextName(page, name) {
  return publicContextItem(page, name).getByTestId('contexts-public-item-name');
}

async function openContexts(page) {
  await page.getByTestId('layout-nav-contexts').click();
  await expect(page.getByTestId('contexts-root')).toBeVisible();
}

test.describe('Контексты', () => {
  test('создание частного контекста', async ({ page, request }) => {
    const user = await createTestUser(request, 'ctx-create');
    await loginViaUi(page, user.email, user.password);
    await openContexts(page);

    const name = uniqueContextName('Офис');
    await page.getByTestId('contexts-create-input').fill(name);
    await page.getByTestId('contexts-create-submit').click();

    await expect(myContextName(page, name)).toBeVisible();
    // Частный контекст: бейджа «Публичный» нет, и в каталоге его тоже нет.
    await expect(myContextItem(page, name).getByTestId('contexts-item-public')).toHaveCount(0);
    await expect(publicContextName(page, name)).toHaveCount(0);
  });

  test('создание публичного контекста показывает его в каталоге', async ({ page, request }) => {
    const user = await createTestUser(request, 'ctx-public');
    await loginViaUi(page, user.email, user.password);
    await openContexts(page);

    const name = uniqueContextName('ПубличноеМесто');
    await page.getByTestId('contexts-create-input').fill(name);
    await page.getByTestId('contexts-create-public').check();
    await page.getByTestId('contexts-create-submit').click();

    await expect(myContextName(page, name)).toBeVisible();
    await expect(myContextItem(page, name).getByTestId('contexts-item-public')).toBeVisible();
    // Свой публичный контекст виден в каталоге с пометкой «Ваш».
    await expect(publicContextName(page, name)).toBeVisible();
    await expect(publicContextItem(page, name).getByTestId('contexts-public-mine')).toBeVisible();
  });

  test('переименование сохраняет новое имя', async ({ page, request }) => {
    const user = await createTestUser(request, 'ctx-rename');
    const context = await createContextViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await openContexts(page);
    await expect(myContextName(page, context.name)).toBeVisible();

    await page.getByTestId('contexts-item-rename').click();
    await expect(page.getByTestId('contexts-rename-input')).toBeVisible();
    await expect(page.getByTestId('contexts-rename-input')).toHaveValue(context.name);

    await page.getByTestId('contexts-rename-cancel').click();
    await expect(page.getByTestId('contexts-rename-input')).toBeHidden();

    const newName = uniqueContextName('Переименованный');
    await page.getByTestId('contexts-item-rename').click();
    await page.getByTestId('contexts-rename-input').fill(newName);
    await page.getByTestId('contexts-rename-save').click();

    await expect(myContextName(page, newName)).toBeVisible();
    await expect(myContextName(page, context.name)).toHaveCount(0);
  });

  test('переключение публичности меняет состав каталога', async ({ page, request }) => {
    const user = await createTestUser(request, 'ctx-toggle');
    const context = await createContextViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await openContexts(page);
    await expect(myContextName(page, context.name)).toBeVisible();

    await page.getByTestId('contexts-item-toggle-public').click();
    await expect(myContextItem(page, context.name).getByTestId('contexts-item-public')).toBeVisible();
    await expect(publicContextName(page, context.name)).toBeVisible();

    await page.getByTestId('contexts-item-toggle-public').click();
    await expect(myContextItem(page, context.name).getByTestId('contexts-item-public')).toHaveCount(0);
    await expect(publicContextName(page, context.name)).toHaveCount(0);
  });

  test('удаление контекста требует подтверждения', async ({ page, request }) => {
    const user = await createTestUser(request, 'ctx-delete');
    const context = await createContextViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await openContexts(page);
    await expect(myContextName(page, context.name)).toBeVisible();

    await page.getByTestId('contexts-item-delete').click();
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await page.getByTestId('confirm-cancel').click();
    await expect(page.getByTestId('confirm-dialog')).toBeHidden();
    await expect(myContextName(page, context.name)).toBeVisible();

    await page.getByTestId('contexts-item-delete').click();
    await page.getByTestId('confirm-ok').click();

    await expect(myContextName(page, context.name)).toHaveCount(0);
  });

  test('публичный каталог и «Добавить себе» копирует чужой контекст', async ({ page, request }) => {
    const owner = await createTestUser(request, 'ctx-owner');
    const shared = await createContextViaApi(request, owner, { name: uniqueContextName('Общий'), isPublic: true });

    const joiner = await createTestUser(request, 'ctx-joiner');
    await loginViaUi(page, joiner.email, joiner.password);
    await openContexts(page);

    await expect(publicContextName(page, shared.name)).toBeVisible();
    // Чужой контекст — без пометки «Ваш».
    await expect(publicContextItem(page, shared.name).getByTestId('contexts-public-mine')).toHaveCount(0);

    // Каталог общий на весь прогон: у чужих публичных контекстов тоже есть
    // кнопка «Добавить себе», поэтому нажимаем кнопку в строке нужного контекста.
    await publicContextItem(page, shared.name).getByTestId('contexts-public-add').click();
    await expect(page.getByTestId('contexts-add-notice')).toBeVisible();
    await expect(page.getByTestId('contexts-add-notice')).toContainText(shared.name);
    await expect(myContextName(page, shared.name)).toBeVisible();
    // Копия — отдельная запись другого владельца: в каталоге у чужой строки
    // остаётся кнопка добавления, а не пометка «Ваш».
    await expect(publicContextItem(page, shared.name).getByTestId('contexts-public-mine')).toHaveCount(0);
    await expect(publicContextItem(page, shared.name).getByTestId('contexts-public-add')).toBeEnabled();
  });

  test('повтор имени контекста показывает понятную ошибку', async ({ page, request }) => {
    const user = await createTestUser(request, 'ctx-dupe');
    await loginViaUi(page, user.email, user.password);
    await openContexts(page);

    const name = uniqueContextName('Дом');
    await page.getByTestId('contexts-create-input').fill(name);
    await page.getByTestId('contexts-create-submit').click();
    await expect(myContextName(page, name)).toBeVisible();

    await page.getByTestId('contexts-create-input').fill(name);
    await page.getByTestId('contexts-create-submit').click();

    await expect(page.getByTestId('contexts-action-error')).toBeVisible();
    await expect(page.getByTestId('contexts-action-error')).toContainText('Такой контекст у вас уже есть');
    // Вторая копия не создалась: строка с именем в списке одна.
    await expect(myContextName(page, name)).toHaveCount(1);
  });

  test('«Открыть задачи» ведёт к отфильтрованному списку задач', async ({ page, request }) => {
    const user = await createTestUser(request, 'ctx-tasks');
    const context = await createContextViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await openContexts(page);
    await expect(myContextName(page, context.name)).toBeVisible();

    await page.getByTestId('contexts-item-tasks-link').click();

    await expect(page).toHaveURL(new RegExp(`/tasks\\?contextId=${context.id}$`));
    await expect(page.getByTestId('task-filters')).toBeVisible();
  });
});
