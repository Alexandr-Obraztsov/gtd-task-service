const { Notification } = require('../models');
const { toPage } = require('../utils/pagination');
const { ACTIONS, loadAccessible } = require('./accessPolicy');

const RESOURCE_TYPE = 'Notification';
// Уведомления — строго личные: moderator и admin тоже видят и меняют только
// свои, поэтому привилегированных ролей в политике нет.
const OWN_ONLY_POLICY = Object.freeze({ read: null, update: null, delete: null });
const LIST_ORDER = Object.freeze([['createdAt', 'DESC'], ['id', 'DESC']]);
const UNREAD_WHERE = Object.freeze({ readAt: null });

function loadOwnNotification(actor, id, action) {
  return loadAccessible(Notification, id, actor, action, RESOURCE_TYPE, OWN_ONLY_POLICY);
}

async function countUnread(ownerId) {
  return Notification.count({ where: { ownerId, ...UNREAD_WHERE } });
}

async function listNotifications(actor, { unreadOnly, limit, offset }) {
  const where = { ownerId: actor.id };
  if (unreadOnly) {
    where.readAt = null;
  }
  const result = await Notification.findAndCountAll({ where, limit, offset, order: LIST_ORDER });
  // unreadCount считается отдельно от фильтра: бейдж непрочитанных не должен
  // исчезать, когда пользователь читает только непрочитанные.
  const unreadCount = await countUnread(actor.id);
  return { ...toPage(result, { limit, offset }), unreadCount };
}

async function getUnreadCount(actor) {
  return { unreadCount: await countUnread(actor.id) };
}

async function markAllRead(actor) {
  await Notification.update({ readAt: new Date() }, { where: { ownerId: actor.id, ...UNREAD_WHERE } });
}

async function markRead(actor, id) {
  const notification = await loadOwnNotification(actor, id, ACTIONS.READ);
  if (notification.readAt !== null) {
    // Повторная отметка идемпотентна: уже прочитанное остаётся без изменений.
    return notification;
  }
  await notification.update({ readAt: new Date() }, { fields: ['readAt'] });
  return notification;
}

async function deleteNotification(actor, id) {
  const notification = await loadOwnNotification(actor, id, ACTIONS.DELETE);
  await notification.destroy();
}

module.exports = { listNotifications, getUnreadCount, markAllRead, markRead, deleteNotification };
