const { Op } = require('sequelize');
const { sequelize, Task, Notification, User } = require('../models');
const config = require('../config/env');
const { logger } = require('../utils/logger');
const { NOTIFICATION_TYPE } = require('../models/notification.model');
const { TASK_STATUS } = require('../utils/taskStatus');
const { createMailer } = require('./mailer');

// Партия за один проход, чтобы длинная очередь не блокировала событийный цикл (контракт C3).
const BATCH_LIMIT = 200;
const REMINDER_MESSAGE_PREFIX = 'Напоминание: ';
const DUE_MESSAGE_PREFIX = 'Наступил срок: ';

const DEFAULT_MAILER = createMailer(config);

// Нарушение уникального индекса (taskId, type, fireFor) — параллельное срабатывание
// того же напоминания; в PostgreSQL это ошибка 23505.
function isUniqueViolation(error) {
  return error?.name === 'SequelizeUniqueConstraintError' || error?.original?.code === '23505';
}

// Условия срабатывания: remindAt/dueDate не пусты, наступили и уведомление ещё не создано.
// NULL <= теперь ложно в SQL, поэтому «не пусто» покрывается самим сравнением.
function dueTasksWhere(now) {
  return {
    status: { [Op.ne]: TASK_STATUS.DONE },
    [Op.or]: [
      { remindAt: { [Op.lte]: now }, remindedAt: null },
      { dueDate: { [Op.lte]: now }, dueRemindedAt: null },
    ],
  };
}

// Sequelize отдаёт столбцы DATE объектами Date, но строка задачи может прийти
// и мимо модели (сырые запросы, очередь задач между процессами). Явно приводим
// даты к Date: строка '2030-…' при сравнении с Date даёт NaN <= x, то есть
// всегда false — напоминание молча не срабатывало бы.
function toNullableDate(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return value instanceof Date ? value : new Date(value);
}

function collectFires(task, now) {
  const fires = [];
  const remindAt = toNullableDate(task.remindAt);
  const dueDate = toNullableDate(task.dueDate);
  if (remindAt !== null && remindAt <= now && task.remindedAt === null) {
    fires.push({
      type: NOTIFICATION_TYPE.REMINDER,
      fireFor: remindAt,
      message: `${REMINDER_MESSAGE_PREFIX}${task.title}`,
    });
  }
  if (dueDate !== null && dueDate <= now && task.dueRemindedAt === null) {
    fires.push({
      type: NOTIFICATION_TYPE.DUE,
      fireFor: dueDate,
      message: `${DUE_MESSAGE_PREFIX}${task.title}`,
    });
  }
  return fires;
}

// Отдельная транзакция на задачу: строка перечитывается с блокировкой на запись,
// условие перепроверяется, уведомления создаются и ставятся флаги.
async function fireForTask(taskId, now) {
  const notifications = [];
  await sequelize.transaction(async (transaction) => {
    const task = await Task.findByPk(taskId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!task || task.status === TASK_STATUS.DONE) {
      return;
    }
    const fires = collectFires(task, now);
    for (const fire of fires) {
      // SAVEPOINT вокруг вставки: при нарушении уникального индекса откатывается
      // только она, остальная транзакция продолжается — пропуск без ошибки.
      try {
        await sequelize.transaction({ transaction }, async () => {
          notifications.push(await Notification.create({
            ownerId: task.ownerId,
            taskId: task.id,
            type: fire.type,
            title: task.title,
            message: fire.message,
            fireFor: fire.fireFor,
          }, { transaction }));
        });
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }
      }
    }
    const flags = {};
    if (fires.some((fire) => fire.type === NOTIFICATION_TYPE.REMINDER)) {
      flags.remindedAt = now;
    }
    if (fires.some((fire) => fire.type === NOTIFICATION_TYPE.DUE)) {
      flags.dueRemindedAt = now;
    }
    if (Object.keys(flags).length > 0) {
      await task.update(flags, { transaction, fields: Object.keys(flags) });
    }
  });
  return notifications;
}

// Письмо после фиксации транзакции и только тем, кто включил emailNotifications.
// Ошибка SMTP не прерывает обработку: пишется в журнал и в errors.
async function sendNotificationEmail(notification, mailer, errors) {
  const owner = await User.findByPk(notification.ownerId);
  if (!owner || owner.emailNotifications !== true) {
    return 0;
  }
  try {
    const result = await mailer.sendReminder({
      to: owner.email,
      taskTitle: notification.title,
      message: notification.message,
      fireFor: notification.fireFor,
      taskId: notification.taskId,
    });
    // Транспорт none отвечает skipped: письмо не отправлялось — не считается.
    return result && result.skipped ? 0 : 1;
  } catch (error) {
    logger.error('reminder_email_failed', {
      notificationId: notification.id,
      message: error.message,
    });
    errors.push(`Письмо для уведомления ${notification.id} не отправлено: ${error.message}`);
    return 0;
  }
}

// Выбирает задачи одним запросом и возвращает { created, emailsSent, errors } (контракт C3).
async function processDueReminders({ now = new Date(), mailer = DEFAULT_MAILER } = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const created = [];
  const errors = [];
  let emailsSent = 0;

  const tasks = await Task.findAll({
    where: dueTasksWhere(nowDate),
    limit: BATCH_LIMIT,
    order: [['id', 'ASC']],
  });

  for (const task of tasks) {
    const fired = await fireForTask(task.id, nowDate);
    created.push(...fired);
    for (const notification of fired) {
      emailsSent += await sendNotificationEmail(notification, mailer, errors);
    }
  }

  return { created, emailsSent, errors };
}

module.exports = { processDueReminders, collectFires };
