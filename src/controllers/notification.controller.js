const notificationService = require('../services/notification.service');

async function list(req, res) {
  res.status(200).json(await notificationService.listNotifications(req.actor, req.validated.query));
}

async function unreadCount(req, res) {
  res.status(200).json(await notificationService.getUnreadCount(req.actor));
}

async function readAll(req, res) {
  await notificationService.markAllRead(req.actor);
  res.status(204).send();
}

async function markRead(req, res) {
  const notification = await notificationService.markRead(req.actor, req.validated.params.id);
  res.status(200).json(notification);
}

async function remove(req, res) {
  await notificationService.deleteNotification(req.actor, req.validated.params.id);
  res.status(204).send();
}

module.exports = { list, unreadCount, readAll, markRead, remove };
