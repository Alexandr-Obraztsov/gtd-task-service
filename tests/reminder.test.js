const config = require('../src/config/env');
const { Op } = require('sequelize');
const { Task, User } = require('../src/models');
const { processDueReminders } = require('../src/reminder/reminder.service');
const { createMailer } = require('../src/reminder/mailer');
const {
  prepareDatabase,
  cleanupDatabase,
  closeDatabase,
  createUser,
  createTask,
  createNotification,
} = require('./helpers/db');
const { startSmtpServer } = require('./helpers/smtp');

// processDueReminders (контракт C3) | условие | результат | названия тестов
// remindAt в прошлом | уведомление reminder, fireFor = remindAt, remindedAt = now | «срабатывает по remindAt…»
// dueDate в прошлом | уведомление due, fireFor = dueDate, dueRemindedAt = now | «срабатывает по dueDate…»
// remindAt и dueDate в прошлом у одной задачи | два уведомления: reminder, затем due | «обе даты одной задачи…»
// статус done | ничего | «для выполненной задачи…»
// remindAt/dueDate в будущем | ничего | «для будущих дат…»
// повторный вызов | ноль новых уведомлений и ноль писем | «второй вызов — идемпотентен…»
// remindAt изменён, remindedAt сброшен | повторное срабатывание с новым fireFor | «после сброса remindAt…»
// (taskId, type, fireFor) уже существует | пропуск без ошибки, флаг ставится | «чужое (параллельное) срабатывание…»
// emailNotifications = true | письмо на локальный SMTP: конверт, тема, текст со ссылкой | «доставляет письмо на локальный SMTP…»
// emailNotifications = false | письмо не отправляется, уведомление создаётся | «при emailNotifications = false…»
// SMTP недоступен | errors заполнен, обработка продолжена | «ошибка SMTP не прерывает…»

// Фиксированное «сейчас»: время в тестах не ждут, передают через now (контракт C5).
const NOW = new Date('2030-05-10T12:00:00.000Z');
const PAST = new Date('2030-05-10T10:00:00.000Z');
const OTHER_PAST = new Date('2030-05-10T11:00:00.000Z');
const FUTURE = new Date('2030-06-10T10:00:00.000Z');

beforeAll(async () => {
  await prepareDatabase();
  // База тестов общая: задачи прошлых прогонов (пользователи, зарегистрированные
  // через API, чистке по @jest.gtd.test не поддаются) с наступившими датами
  // занимали бы партию до 200 и попадали в счётчики писем. Помечаем их как
  // «уже напомненные», чтобы сценарии ниже видели только свои задачи.
  await Task.update(
    { remindedAt: NOW, dueRemindedAt: NOW },
    {
      where: {
        status: { [Op.ne]: 'done' },
        [Op.or]: [
          { remindAt: { [Op.lte]: NOW }, remindedAt: null },
          { dueDate: { [Op.lte]: NOW }, dueRemindedAt: null },
        ],
      },
    },
  );
});

afterAll(async () => {
  await cleanupDatabase();
  await closeDatabase();
});

function plain(notification) {
  return notification.get({ plain: true });
}

describe('processDueReminders: срабатывание условий', () => {
  test('срабатывает по remindAt: уведомление reminder с fireFor = remindAt и флагом remindedAt', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { title: 'Позвонить клиенту', remindAt: PAST });
    const { created, emailsSent, errors } = await processDueReminders({ now: NOW });

    const mine = created.filter((item) => item.taskId === task.id);
    expect(mine).toHaveLength(1);
    const notification = plain(mine[0]);
    expect(notification.type).toBe('reminder');
    expect(notification.ownerId).toBe(user.id);
    expect(notification.title).toBe('Позвонить клиенту');
    expect(notification.message).toBe('Напоминание: Позвонить клиенту');
    expect(notification.fireFor.toISOString()).toBe(PAST.toISOString());
    expect(emailsSent).toBe(0); // в тестах транспорт none (tests/setup.js)
    expect(errors).toEqual([]);

    const updated = await Task.findByPk(task.id);
    expect(updated.remindedAt.toISOString()).toBe(NOW.toISOString());
    expect(updated.dueRemindedAt).toBeNull();
  });

  test('срабатывает по dueDate: уведомление due с fireFor = dueDate и флагом dueRemindedAt', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { title: 'Сдать отчёт', dueDate: PAST });
    const { created } = await processDueReminders({ now: NOW });

    const notification = plain(created.find((item) => item.taskId === task.id));
    expect(notification.type).toBe('due');
    expect(notification.message).toBe('Наступил срок: Сдать отчёт');
    expect(notification.fireFor.toISOString()).toBe(PAST.toISOString());

    const updated = await Task.findByPk(task.id);
    expect(updated.dueRemindedAt.toISOString()).toBe(NOW.toISOString());
    expect(updated.remindedAt).toBeNull();
  });

  test('обе даты одной задачи дают два уведомления: сначала reminder, затем due', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { title: 'Подготовить демо', remindAt: PAST, dueDate: OTHER_PAST });
    const { created } = await processDueReminders({ now: NOW });

    const mine = created.filter((item) => item.taskId === task.id);
    expect(mine.map((item) => item.type)).toEqual(['reminder', 'due']);
    expect(mine[0].fireFor.toISOString()).toBe(PAST.toISOString());
    expect(mine[1].fireFor.toISOString()).toBe(OTHER_PAST.toISOString());

    const updated = await Task.findByPk(task.id);
    expect(updated.remindedAt.toISOString()).toBe(NOW.toISOString());
    expect(updated.dueRemindedAt.toISOString()).toBe(NOW.toISOString());
  });

  test('для выполненной задачи напоминаний нет', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { title: 'Уже сделано', status: 'done', remindAt: PAST, dueDate: PAST });
    const { created } = await processDueReminders({ now: NOW });

    expect(created.filter((item) => item.taskId === task.id)).toHaveLength(0);
    const updated = await Task.findByPk(task.id);
    expect(updated.remindedAt).toBeNull();
    expect(updated.dueRemindedAt).toBeNull();
  });

  test('для будущих remindAt и dueDate напоминаний нет', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { title: 'На будущее', remindAt: FUTURE, dueDate: FUTURE });
    const { created } = await processDueReminders({ now: NOW });

    expect(created.filter((item) => item.taskId === task.id)).toHaveLength(0);
    const updated = await Task.findByPk(task.id);
    expect(updated.remindedAt).toBeNull();
    expect(updated.dueRemindedAt).toBeNull();
  });

  test('второй вызов не создаёт новых уведомлений (идемпотентность)', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { title: 'Однократное', remindAt: PAST, dueDate: PAST });
    const first = await processDueReminders({ now: NOW });
    expect(first.created.filter((item) => item.taskId === task.id)).toHaveLength(2);

    const second = await processDueReminders({ now: NOW });
    expect(second.created.filter((item) => item.taskId === task.id)).toHaveLength(0);
    expect(second.emailsSent).toBe(0);
    expect(second.errors).toEqual([]);
  });

  test('после сброса remindAt напоминание срабатывает повторно с новым fireFor', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { title: 'Перенесённое', remindAt: PAST });
    await processDueReminders({ now: NOW });

    // Правило C2: при изменении remindAt сервис задачи сбрасывает remindedAt;
    // здесь сброс имитируется напрямую на модели. Экземпляр перечитывается:
    // у созданного здесь remindedAt в памяти null, и Sequelize не увидел бы
    // «изменения» на null, хотя в базе после прохода стоит NOW.
    const fresh = await Task.findByPk(task.id);
    await fresh.update({ remindAt: OTHER_PAST, remindedAt: null });
    const { created } = await processDueReminders({ now: NOW });

    const mine = created.filter((item) => item.taskId === task.id);
    expect(mine).toHaveLength(1);
    expect(mine[0].type).toBe('reminder');
    expect(mine[0].fireFor.toISOString()).toBe(OTHER_PAST.toISOString());
  });

  test('уже существующее уведомление (taskId, type, fireFor) пропускается без ошибки', async () => {
    const user = await createUser();
    const task = await createTask(user.id, { title: 'Параллельное', remindAt: PAST });
    // Уведомление создал «параллельный» проход, флаг задача ещё не получила.
    await createNotification(user.id, { taskId: task.id, type: 'reminder', fireFor: PAST });

    const { created, errors } = await processDueReminders({ now: NOW });
    expect(created.filter((item) => item.taskId === task.id)).toHaveLength(0);
    expect(errors).toEqual([]);
    // Флаг всё равно ставится, чтобы задача не выбиралась бесконечно.
    const updated = await Task.findByPk(task.id);
    expect(updated.remindedAt.toISOString()).toBe(NOW.toISOString());
  });
});

describe('processDueReminders: доставка писем', () => {
  function smtpMailer(port) {
    return createMailer({
      ...config,
      reminder: {
        ...config.reminder,
        mailTransport: 'smtp',
        smtp: { ...config.reminder.smtp, host: '127.0.0.1', port, secure: false, user: '', pass: '' },
      },
    });
  }

  test('при emailNotifications = true письмо доставляется на локальный SMTP', async () => {
    const smtp = await startSmtpServer();
    try {
      const user = await createUser(); // emailNotifications по умолчанию true
      const task = await createTask(user.id, { title: 'Письменная', remindAt: PAST });
      const { created, emailsSent, errors } = await processDueReminders({ now: NOW, mailer: smtpMailer(smtp.port) });

      expect(created.filter((item) => item.taskId === task.id)).toHaveLength(1);
      expect(emailsSent).toBe(1);
      expect(errors).toEqual([]);
      expect(smtp.messages).toHaveLength(1);
      const letter = smtp.messages[0];
      expect(letter.envelope.to).toEqual([user.email]);
      expect(letter.envelope.from).toBe('no-reply@gtd.local');
      expect(letter.subject).toBe('GTD Tasks: Напоминание — Письменная');
      expect(letter.text).toContain('Напоминание: Письменная');
      expect(letter.text).toContain(`Открыть задачу: ${config.reminder.publicAppUrl}/tasks/${task.id}`);
      expect(letter.html).toContain(`/tasks/${task.id}`);
    } finally {
      await smtp.stop();
    }
  });

  test('при emailNotifications = false письмо не отправляется, уведомление создаётся', async () => {
    const smtp = await startSmtpServer();
    try {
      const user = await createUser();
      await User.update({ emailNotifications: false }, { where: { id: user.id } });
      const task = await createTask(user.id, { title: 'Без писем', remindAt: PAST });
      const { created, emailsSent } = await processDueReminders({ now: NOW, mailer: smtpMailer(smtp.port) });

      expect(created.filter((item) => item.taskId === task.id)).toHaveLength(1);
      expect(emailsSent).toBe(0);
      expect(smtp.messages).toHaveLength(0);
    } finally {
      await smtp.stop();
    }
  });

  test('ошибка SMTP не прерывает обработку и попадает в errors', async () => {
    const user = await createUser();
    const first = await createTask(user.id, { title: 'Первое', remindAt: PAST });
    const second = await createTask(user.id, { title: 'Второе', remindAt: PAST });
    // Порт 1 на localhost ничего не слушает — каждая отправка падает с ECONNREFUSED.
    const { created, emailsSent, errors } = await processDueReminders({ now: NOW, mailer: smtpMailer(1) });

    expect(created.filter((item) => item.taskId === first.id)).toHaveLength(1);
    expect(created.filter((item) => item.taskId === second.id)).toHaveLength(1);
    expect(emailsSent).toBe(0);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('не отправлено');
  });
});
