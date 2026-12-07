// Сценарии уведомлений: напоминание появляется в колокольчике и на странице
// не позднее чем через 5 с после срока (задача создаётся через API с remindAt
// в прошлом), «Прочитано», «Прочитать все», удаление с подтверждением,
// флажок «Напоминания письмом» (письма в mail.log стенда), панель «Сегодня».
// Локаторы — только по data-testid (getByTestId).
const { test, expect } = require('@playwright/test');
const {
  createTestUser,
  createTaskViaApi,
  getMeViaApi,
  isoAt,
  loginViaUi,
  mailEntries,
  countMailTo,
  uniqueTitle,
  waitForMailTo,
  waitForNotification,
} = require('./helpers');

// Уведомление в ленте по названию задачи: data-testid="notifications-item".
function notificationItem(page, title) {
  return page.getByTestId('notifications-item').filter({ hasText: title });
}

async function openNotifications(page) {
  await page.getByTestId('notification-center-link').click();
  await expect(page.getByTestId('notifications-root')).toBeVisible();
}

// Задача с напоминанием в прошлом: планировщик стенда (опрос раз в секунду)
// срабатывает сразу после создания.
async function createReminderTask(request, user, prefix) {
  const title = uniqueTitle(prefix);
  const task = await createTaskViaApi(request, user, { title, remindAt: isoAt(-30) });
  await waitForNotification(request, user, { title, type: 'reminder' });
  return task;
}

test.describe('Уведомления', () => {
  test('напоминание появляется в колокольчике и на странице не позднее чем через 5 с после срока', async ({ page, request }) => {
    const user = await createTestUser(request, 'remind-fast');
    await loginViaUi(page, user.email, user.password);

    const title = uniqueTitle('Напоминание пяти секунд');
    const startedAt = Date.now();
    await createTaskViaApi(request, user, { title, remindAt: isoAt(-30) });

    // Срок уже в прошлом: планировщик стенда (опрос раз в секунду) срабатывает
    // сразу. Колокольчик читает счётчик при загрузке страницы — ждём уведомление
    // в API и один раз перезагружаем страницу; весь путь укладывается в 5 с.
    await waitForNotification(request, user, { title, type: 'reminder' }, { timeoutMs: 3000 });
    await page.reload();
    await expect(page.getByTestId('notification-center-count')).toBeVisible({ timeout: 1500 });

    expect(Date.now() - startedAt).toBeLessThanOrEqual(5000);

    await openNotifications(page);
    await expect(notificationItem(page, title)).toBeVisible();
    await expect(notificationItem(page, title).getByTestId('notifications-item-type')).toHaveText('Напоминание');
  });

  test('«Прочитано» убирает отметку и работает с фильтром непрочитанных', async ({ page, request }) => {
    const user = await createTestUser(request, 'read-one');
    const task = await createReminderTask(request, user, 'Напоминание прочитать');
    await loginViaUi(page, user.email, user.password);
    await openNotifications(page);

    const item = notificationItem(page, task.title);
    await expect(item).toBeVisible();
    await expect(item.getByTestId('notifications-item-unread')).toBeVisible();

    await item.getByTestId('notifications-item-read').click();
    await expect(item.getByTestId('notifications-item-unread')).toBeHidden();
    await expect(page.getByTestId('notifications-total')).toContainText('непрочитанных: 0');

    await page.getByTestId('notifications-filter-unread').click();
    await expect(notificationItem(page, task.title)).toBeHidden();
  });

  test('«Прочитать все» обнуляет непрочитанные и счётчик колокольчика', async ({ page, request }) => {
    const user = await createTestUser(request, 'read-all');
    const first = await createReminderTask(request, user, 'Напоминание первое');
    const second = await createReminderTask(request, user, 'Напоминание второе');
    await loginViaUi(page, user.email, user.password);
    await openNotifications(page);
    await expect(notificationItem(page, first.title)).toBeVisible();
    await expect(notificationItem(page, second.title)).toBeVisible();
    await expect(page.getByTestId('notification-center-count')).toBeVisible();

    await page.getByTestId('notifications-read-all').click();

    await expect(page.getByTestId('notifications-total')).toContainText('непрочитанных: 0');
    await expect(page.getByTestId('notifications-item-unread')).toHaveCount(0);
    await expect(page.getByTestId('notifications-read-all')).toBeDisabled();

    // Колокольчик обновляется после перезагрузки страницы.
    await page.reload();
    await expect(page.getByTestId('notification-center-count')).toBeHidden();
  });

  test('удаление уведомления требует подтверждения', async ({ page, request }) => {
    const user = await createTestUser(request, 'notify-delete');
    const task = await createReminderTask(request, user, 'Напоминание удалить');
    await loginViaUi(page, user.email, user.password);
    await openNotifications(page);
    await expect(notificationItem(page, task.title)).toBeVisible();

    await notificationItem(page, task.title).getByTestId('notifications-item-delete').click();
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await page.getByTestId('confirm-cancel').click();
    await expect(page.getByTestId('confirm-dialog')).toBeHidden();
    await expect(notificationItem(page, task.title)).toBeVisible();

    await notificationItem(page, task.title).getByTestId('notifications-item-delete').click();
    await page.getByTestId('confirm-ok').click();

    await expect(notificationItem(page, task.title)).toBeHidden();
    await expect(page.getByTestId('notifications-total')).toContainText('Всего: 0');
  });

  test('флажок «Напоминания письмом» управляет доставкой писем', async ({ page, request }) => {
    const user = await createTestUser(request, 'mail-flag');

    // Включённый по умолчанию флажок: письмо с темой и названием задачи попадает в mail.log.
    const titleOn = uniqueTitle('Письмо включено');
    await createTaskViaApi(request, user, { title: titleOn, remindAt: isoAt(-30) });
    await waitForMailTo(user.email, 1);
    const letters = mailEntries().filter((entry) => entry.to === user.email);
    expect(letters.length).toBeGreaterThanOrEqual(1);
    expect(letters[letters.length - 1].subject).toContain(titleOn);

    await loginViaUi(page, user.email, user.password);
    await openNotifications(page);
    await expect(page.getByTestId('preferences-checkbox')).toBeChecked();
    // Флажок управляется асинхронным PATCH /auth/me: снимаем кликом и ждём,
    // пока ответ сервера обновит состояние.
    await page.getByTestId('preferences-checkbox').click();
    await expect(page.getByTestId('preferences-checkbox')).not.toBeChecked();
    const me = await getMeViaApi(request, user);
    expect(me.emailNotifications).toBe(false);

    // Выключенный флажок: уведомление создаётся, а письмо не отправляется.
    const mailCountBefore = countMailTo(user.email);
    const titleOff = uniqueTitle('Письмо выключено');
    await createTaskViaApi(request, user, { title: titleOff, remindAt: isoAt(-30) });
    await waitForNotification(request, user, { title: titleOff, type: 'reminder' });
    // Письмо пишется сразу после фиксации уведомления — даём планировщику секунды.
    await page.waitForTimeout(2000);
    expect(countMailTo(user.email)).toBe(mailCountBefore);
  });

  test('панель «Сегодня» показывает напоминание, просрочку и счётчики списков', async ({ page, request }) => {
    const user = await createTestUser(request, 'today');
    await createTaskViaApi(request, user, { title: uniqueTitle('Входящая раз'), notes: '' });
    await createTaskViaApi(request, user, { title: uniqueTitle('Входящая два') });
    const overdueTask = await createTaskViaApi(request, user, {
      title: uniqueTitle('Просроченная на сегодня'),
      dueDate: isoAt(-3600),
    });
    const reminderTask = await createReminderTask(request, user, 'Напоминание на главную');

    await loginViaUi(page, user.email, user.password);
    await page.getByTestId('layout-nav-home').click();
    await expect(page.getByTestId('home-today-root')).toBeVisible();

    // Непрочитанное напоминание в панели уведомлений.
    await expect(page.getByTestId('home-notification-item').filter({ hasText: reminderTask.title })).toBeVisible();

    // Просроченная задача в «Задачи на сегодня» с бейджем «Просрочено».
    const overdueItem = page.getByTestId('home-today-task-item').filter({ hasText: overdueTask.title });
    await expect(overdueItem).toBeVisible();
    await expect(overdueItem.getByTestId('home-today-task-overdue')).toBeVisible();

    // Счётчики GTD: три входящие (две обычные, просроченная и напоминание — тоже inbox).
    await expect(page.getByTestId('home-count-inbox')).toContainText('4');

    // Отметить выполненной прямо с панели: задача уходит из «на сегодня»,
    // счётчики пересчитываются.
    await overdueItem.getByTestId('home-today-task-toggle').click();
    await expect(overdueItem).toBeHidden();
    await expect(page.getByTestId('home-count-inbox')).toContainText('3');
    await expect(page.getByTestId('home-count-done')).toContainText('1');
  });
});
