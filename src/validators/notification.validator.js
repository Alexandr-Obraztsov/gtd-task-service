const Joi = require('joi');
const { idParams } = require('./common');

const MAX_INT = 2147483647;
// Уведомлений обычно больше задач: страница по умолчанию крупнее — 50 (C2).
const DEFAULT_NOTIFICATION_PAGE_SIZE = 50;

const list = {
  query: Joi.object({
    unreadOnly: Joi.boolean().default(false),
    limit: Joi.number().integer().min(1).max(100).default(DEFAULT_NOTIFICATION_PAGE_SIZE),
    offset: Joi.number().integer().min(0).max(MAX_INT).default(0),
  }),
};

const unreadCount = {};

const readAll = {};

const markRead = {
  params: idParams,
};

const remove = {
  params: idParams,
};

module.exports = { list, unreadCount, readAll, markRead, remove };
