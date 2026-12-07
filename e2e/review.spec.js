// Сценарии обзора недели: период, счётчики по статусам, чек-лист,
// просроченные и предстоящие задачи, застрявшие ожидания (пустые для свежих
// задач), проекты без следующего действия, проекты «Когда-нибудь»,
// кнопка «Обновить». Локаторы — только по data-testid (getByTestId).
const { test, expect } = require('@playwright/test');
const { createTestUser, createProjectViaApi, createTaskViaApi, isoAt, loginViaUi, uniqueTitle } = require('./helpers');

// Значение счётчика статуса: data-testid="weekly-review-count-<статус>".
function statusCount(page, status) {
  return page.getByTestId(`weekly-review-count-${status}`);
}

async function openReview(page) {
  await page.getByTestId('layout-nav-review').click();
  await expect(page.getByTestId('weekly-review-root')).toBeVisible();
}

test.describe('Обзор недели', () => {
  test('пустой обзор для нового пользователя', async ({ page, request }) => {
    const user = await createTestUser(request, 'review-empty');
    await loginViaUi(page, user.email, user.password);
    await openReview(page);

    await expect(page.getByText('Дел для обзора нет')).toBeVisible();
    await expect(page.getByTestId('weekly-review-refresh')).toBeVisible();
  });

  test('счётчики, период и чек-лист обзора', async ({ page, request }) => {
    const user = await createTestUser(request, 'review-counts');
    // inbox: две входящие; next, waiting, scheduled, someday, done — по одной;
    // просроченная и предстоящая тоже inbox — всего inbox = 4.
    await createTaskViaApi(request, user, { title: uniqueTitle('Входящая раз') });
    await createTaskViaApi(request, user, { title: uniqueTitle('Входящая два') });
    await createTaskViaApi(request, user, { title: uniqueTitle('Следующая'), status: 'next' });
    await createTaskViaApi(request, user, { title: uniqueTitle('Ждущая'), status: 'waiting', waitingFor: 'Поставщик' });
    await createTaskViaApi(request, user, { title: uniqueTitle('Запланированная'), status: 'scheduled', dueDate: isoAt(86400) });
    await createTaskViaApi(request, user, { title: uniqueTitle('Надчем-нибудь'), status: 'someday' });
    await createTaskViaApi(request, user, { title: uniqueTitle('Сделанная'), status: 'done' });
    await createTaskViaApi(request, user, { title: uniqueTitle('Просроченная'), dueDate: isoAt(-3600) });
    await createTaskViaApi(request, user, { title: uniqueTitle('Предстоящая'), dueDate: isoAt(2 * 86400) });

    await loginViaUi(page, user.email, user.password);
    await openReview(page);

    await expect(page.getByTestId('weekly-review-period')).toBeVisible();
    await expect(page.getByTestId('weekly-review-generated')).toBeVisible();
    await expect(statusCount(page, 'inbox')).toContainText('4');
    await expect(statusCount(page, 'next')).toContainText('1');
    await expect(statusCount(page, 'waiting')).toContainText('1');
    await expect(statusCount(page, 'scheduled')).toContainText('1');
    await expect(statusCount(page, 'someday')).toContainText('1');
    await expect(statusCount(page, 'done')).toContainText('1');

    await expect(page.getByTestId('weekly-review-link-done')).toContainText('Выполнено за неделю: 1');
    for (const list of ['inbox', 'scheduled', 'waiting', 'someday']) {
      await expect(page.getByTestId(`weekly-review-link-${list}`)).toBeVisible();
    }
  });

  test('просроченные и предстоящие задачи в обзорах', async ({ page, request }) => {
    const user = await createTestUser(request, 'review-overdue');
    const overdue = await createTaskViaApi(request, user, { title: uniqueTitle('Просрочка обзора'), dueDate: isoAt(-7200) });
    const dueSoon = await createTaskViaApi(request, user, { title: uniqueTitle('Предстоящая обзора'), dueDate: isoAt(2 * 86400) });

    await loginViaUi(page, user.email, user.password);
    await openReview(page);

    await expect(page.getByTestId('weekly-review-overdue-list')).toBeVisible();
    await expect(page.getByTestId('weekly-review-overdue-list')).toContainText(overdue.title);
    await expect(page.getByTestId('weekly-review-due-soon-list')).toBeVisible();
    await expect(page.getByTestId('weekly-review-due-soon-list')).toContainText(dueSoon.title);
    // Свежее ожидание ещё не «застрявшее»: список пуст, показан текст.
    await expect(page.getByTestId('weekly-review-stale-empty')).toBeVisible();
  });

  test('проекты без следующего действия и проекты «Когда-нибудь»', async ({ page, request }) => {
    const user = await createTestUser(request, 'review-projects');
    const stuck = await createProjectViaApi(request, user, { name: uniqueTitle('Проект без следующего') });
    await createTaskViaApi(request, user, { title: uniqueTitle('Задача без следующего'), projectId: stuck.id });
    await createTaskViaApi(request, user, { title: uniqueTitle('Ещё задача без следующего'), projectId: stuck.id, status: 'waiting' });
    const someday = await createProjectViaApi(request, user, { name: uniqueTitle('Проект когда-нибудь'), status: 'someday' });

    await loginViaUi(page, user.email, user.password);
    await openReview(page);

    await expect(page.getByTestId('weekly-review-without-next-list')).toContainText(stuck.name);
    await expect(page.getByTestId('weekly-review-without-next-list')).toContainText('Незавершённых задач: 2');
    await expect(page.getByTestId('weekly-review-someday-list')).toContainText(someday.name);
  });

  test('кнопка «Обновить» перечитывает обзор', async ({ page, request }) => {
    const user = await createTestUser(request, 'review-refresh');
    await createTaskViaApi(request, user, { title: uniqueTitle('Задача до обновления') });
    await loginViaUi(page, user.email, user.password);
    await openReview(page);
    await expect(statusCount(page, 'inbox')).toContainText('1');

    // Задача, созданная после загрузки обзора, учитывается только после «Обновить».
    await createTaskViaApi(request, user, { title: uniqueTitle('Задача после обновления') });
    await page.getByTestId('weekly-review-refresh').click();

    await expect(statusCount(page, 'inbox')).toContainText('2');
    await expect(page.getByTestId('weekly-review-counts')).toBeVisible();
  });
});
