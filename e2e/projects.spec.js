// Сценарии проектов: создание, редактирование, завершение и возобновление
// (на списке и на странице проекта), задачи проекта (список, статистика,
// «Добавить задачу»), «Убрать из проекта», удаление с подтверждением.
// Локаторы — только по data-testid (getByTestId).
const { test, expect } = require('@playwright/test');
const {
  createTestUser,
  createProjectViaApi,
  createTaskViaApi,
  getTaskViaApi,
  loginViaUi,
  uniqueTitle,
} = require('./helpers');

// Карточка проекта на списке по имени: data-testid="project-card-root".
function projectCard(page, name) {
  return page.getByTestId('project-card-root').filter({ hasText: name });
}

async function openProjects(page) {
  await page.getByTestId('layout-nav-projects').click();
  await expect(page.getByTestId('projects-root')).toBeVisible();
}

test.describe('Проекты', () => {
  test('создание проекта через форму', async ({ page, request }) => {
    const user = await createTestUser(request, 'proj-create');
    await loginViaUi(page, user.email, user.password);
    await openProjects(page);

    const name = uniqueTitle('Проект');
    await page.getByTestId('projects-new-link').click();
    await expect(page).toHaveURL(/\/projects\/new$/);
    await page.getByTestId('project-form-name').fill(name);
    await page.getByTestId('project-form-description').fill('Описание сквозного теста');
    await page.getByTestId('project-form-submit').click();

    await expect(page).toHaveURL(/\/projects\/\d+$/);
    await expect(page.getByTestId('project-details-status')).toHaveText('Активен');
    await expect(page.getByTestId('project-details-stats-total')).toHaveText('0');
    await expect(page.getByTestId('project-details-no-next')).toBeVisible();
  });

  test('редактирование меняет название и описание', async ({ page, request }) => {
    const user = await createTestUser(request, 'proj-edit');
    const project = await createProjectViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await openProjects(page);
    await projectCard(page, project.name).getByTestId('project-card-open').click();
    await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));

    await page.getByTestId('project-details-edit').click();
    await expect(page).toHaveURL(new RegExp(`/projects/${project.id}/edit$`));
    const newName = uniqueTitle('Переименованный проект');
    await page.getByTestId('project-form-name').fill(newName);
    await page.getByTestId('project-form-description').fill('Обновлённое описание');
    await page.getByTestId('project-form-submit').click();

    await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));
    await expect(page.getByTestId('project-details-description')).toHaveText('Обновлённое описание');

    // Новое имя видно и в карточке списка проектов.
    await openProjects(page);
    await expect(projectCard(page, newName).getByTestId('project-card-name')).toBeVisible();
  });

  test('завершение и возобновление в карточке списка', async ({ page, request }) => {
    const user = await createTestUser(request, 'proj-toggle');
    const project = await createProjectViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await openProjects(page);
    await expect(projectCard(page, project.name).getByTestId('project-card-status')).toHaveText('Активен');

    await projectCard(page, project.name).getByTestId('project-card-toggle-status').click();
    await expect(projectCard(page, project.name).getByTestId('project-card-status')).toHaveText('Завершён');
    await expect(projectCard(page, project.name).getByTestId('project-card-toggle-status')).toHaveText('Возобновить');

    await projectCard(page, project.name).getByTestId('project-card-toggle-status').click();
    await expect(projectCard(page, project.name).getByTestId('project-card-status')).toHaveText('Активен');
  });

  test('завершение и возобновление на странице проекта', async ({ page, request }) => {
    const user = await createTestUser(request, 'proj-toggle2');
    const project = await createProjectViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await openProjects(page);
    await projectCard(page, project.name).getByTestId('project-card-open').click();

    await page.getByTestId('project-details-toggle-status').click();
    await expect(page.getByTestId('project-details-status')).toHaveText('Завершён');
    await expect(page.getByTestId('project-details-toggle-status')).toHaveText('Возобновить');

    await page.getByTestId('project-details-toggle-status').click();
    await expect(page.getByTestId('project-details-status')).toHaveText('Активен');
    await expect(page.getByTestId('project-details-toggle-status')).toHaveText('Завершить');
  });

  test('задачи проекта: список, статистика и «Добавить задачу»', async ({ page, request }) => {
    const user = await createTestUser(request, 'proj-tasks');
    const project = await createProjectViaApi(request, user);
    const nextTask = await createTaskViaApi(request, user, { title: uniqueTitle('Проектная следующая'), projectId: project.id, status: 'next' });
    await createTaskViaApi(request, user, { title: uniqueTitle('Проектная входящая'), projectId: project.id });
    await loginViaUi(page, user.email, user.password);
    await openProjects(page);
    await projectCard(page, project.name).getByTestId('project-card-open').click();

    await expect(page.getByTestId('project-details-stats-total')).toHaveText('2');
    await expect(page.getByTestId('project-details-stats-active')).toHaveText('2');
    await expect(page.getByTestId('project-details-stats-done')).toHaveText('0');
    await expect(page.getByTestId('project-details-next-action')).toHaveText(nextTask.title);
    await expect(page.getByTestId('project-details-task-title').filter({ hasText: nextTask.title })).toBeVisible();

    // «Добавить задачу» открывает форму с предзаполненным проектом.
    await page.getByTestId('project-details-add-task').click();
    await expect(page).toHaveURL(new RegExp(`/tasks/new\\?projectId=${project.id}$`));
    await expect(page.getByTestId('task-form-project')).toHaveValue(String(project.id));
    const addedTitle = uniqueTitle('Добавленная из проекта');
    await page.getByTestId('task-form-title').fill(addedTitle);
    await page.getByTestId('task-form-submit').click();

    // После сохранения клиент открывает карточку задачи; со ссылкой на проект
    // возвращаемся на страницу проекта.
    await expect(page).toHaveURL(/\/tasks\/\d+$/);
    await page.getByTestId('task-details-project').click();
    await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));
    await expect(page.getByTestId('project-details-stats-total')).toHaveText('3');
    await expect(page.getByTestId('project-details-task-title').filter({ hasText: addedTitle })).toBeVisible();
  });

  test('«Убрать из проекта» оставляет задачу, но без проекта', async ({ page, request }) => {
    const user = await createTestUser(request, 'proj-remove');
    const project = await createProjectViaApi(request, user);
    const task = await createTaskViaApi(request, user, { title: uniqueTitle('Убираемая'), projectId: project.id });
    await loginViaUi(page, user.email, user.password);
    await openProjects(page);
    await projectCard(page, project.name).getByTestId('project-card-open').click();
    await expect(page.getByTestId('project-details-task-title').filter({ hasText: task.title })).toBeVisible();

    await page.getByTestId('project-details-task-remove').click();

    await expect(page.getByTestId('project-details-tasks-empty')).toBeVisible();
    await expect(page.getByTestId('project-details-stats-total')).toHaveText('0');
    const removed = await getTaskViaApi(request, user, task.id);
    expect(removed.projectId).toBeNull();
    expect(removed.title).toBe(task.title);
  });

  test('удаление проекта требует подтверждения', async ({ page, request }) => {
    const user = await createTestUser(request, 'proj-delete');
    const project = await createProjectViaApi(request, user);
    await loginViaUi(page, user.email, user.password);
    await openProjects(page);
    await expect(projectCard(page, project.name)).toBeVisible();

    await projectCard(page, project.name).getByTestId('project-card-delete').click();
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await page.getByTestId('confirm-cancel').click();
    await expect(page.getByTestId('confirm-dialog')).toBeHidden();
    await expect(projectCard(page, project.name)).toBeVisible();

    await projectCard(page, project.name).getByTestId('project-card-delete').click();
    await page.getByTestId('confirm-ok').click();

    await expect(projectCard(page, project.name)).toHaveCount(0);
    await expect(page.getByTestId('projects-empty')).toBeVisible();
  });
});
