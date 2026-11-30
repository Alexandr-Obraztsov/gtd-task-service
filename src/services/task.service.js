const { Op } = require('sequelize');
const { Task, Project } = require('../models');
const { TASK_STATUS } = require('../utils/taskStatus');
const { pickDefined } = require('../utils/object');
const { toPage } = require('../utils/pagination');
const { ValidationError, ForbiddenError, NotFoundError } = require('../utils/errors');
const { ROLES, hasRole } = require('../utils/roles');
const {
  ACTIONS,
  PRIVILEGED_ROLE_BY_ACTION,
  resolveOwnerScope,
  loadAccessible,
} = require('./accessPolicy');
const { ensureContextOwnedBy } = require('./context.service');

const RESOURCE_TYPE = 'Task';
const WRITABLE_FIELDS = Object.freeze([
  'title',
  'notes',
  'status',
  'dueDate',
  'remindAt',
  'contextId',
  'projectId',
  'waitingFor',
]);
const STORED_FIELDS = Object.freeze([
  ...WRITABLE_FIELDS,
  'ownerId',
  'completedAt',
  'previousStatus',
  'remindedAt',
  'dueRemindedAt',
]);
const LIST_ORDER = Object.freeze([['dueDate', 'ASC NULLS LAST'], ['id', 'ASC']]);
const FULL_UPDATE_DEFAULTS = Object.freeze({
  notes: '',
  status: TASK_STATUS.INBOX,
  dueDate: null,
  remindAt: null,
  contextId: null,
  projectId: null,
  waitingFor: null,
});
const TASK_ACCESS_POLICY = Object.freeze({
  ...PRIVILEGED_ROLE_BY_ACTION,
  [ACTIONS.UPDATE]: ROLES.ADMIN,
});

function loadTask(actor, id, action) {
  return loadAccessible(Task, id, actor, action, RESOURCE_TYPE, TASK_ACCESS_POLICY);
}

function ensureScheduledHasDueDate({ status, dueDate }) {
  if (status === TASK_STATUS.SCHEDULED && !dueDate) {
    throw new ValidationError('Для статуса scheduled поле "dueDate" обязательно', [
      { field: 'dueDate', message: 'Для статуса scheduled поле "dueDate" обязательно' },
    ]);
  }
}

function datesEqual(a, b) {
  if (a === null || a === undefined) {
    return b === null || b === undefined;
  }
  if (b === null || b === undefined) {
    return false;
  }
  return new Date(a).getTime() === new Date(b).getTime();
}

// Правила перехода по статусам (контракт C2): вход в done фиксирует completedAt
// и запоминает предыдущий статус, выход из done обнуляет completedAt, флаги
// уведомлений сбрасываются только при изменившейся дате.
function buildUpdatePatch(task, changes) {
  const patch = { ...changes };
  const oldStatus = task.status;
  const newStatus = patch.status !== undefined ? patch.status : oldStatus;

  if (newStatus === TASK_STATUS.DONE && oldStatus !== TASK_STATUS.DONE) {
    patch.completedAt = new Date();
    patch.previousStatus = oldStatus;
  } else if (newStatus !== TASK_STATUS.DONE && oldStatus === TASK_STATUS.DONE) {
    patch.completedAt = null;
  }

  if ('remindAt' in patch && !datesEqual(patch.remindAt, task.remindAt)) {
    patch.remindedAt = null;
  }
  if ('dueDate' in patch && !datesEqual(patch.dueDate, task.dueDate)) {
    patch.dueRemindedAt = null;
  }
  return patch;
}

function escapeLike(text) {
  return text.replace(/[\\%_]/g, '\\$&');
}

function buildListFilter(ownerId, { status, contextId, projectId, dueBefore, q }) {
  const where = pickDefined({ ownerId, status, contextId, projectId }, ['ownerId', 'status', 'contextId', 'projectId']);
  if (dueBefore) {
    where.dueDate = { [Op.lte]: dueBefore };
  }
  if (q) {
    where.title = { [Op.iLike]: `%${escapeLike(q)}%` };
  }
  return where;
}

async function listTasks(actor, filters) {
  const ownerId = resolveOwnerScope(actor, filters.ownerId, RESOURCE_TYPE);
  const { limit, offset } = filters;
  const where = buildListFilter(ownerId, filters);
  const result = await Task.findAndCountAll({ where, limit, offset, order: LIST_ORDER });
  return toPage(result, { limit, offset });
}

async function listDueReminders(actor, { limit, offset }) {
  const result = await Task.findAndCountAll({
    where: {
      ownerId: actor.id,
      status: { [Op.ne]: TASK_STATUS.DONE },
      remindAt: { [Op.lte]: new Date() },
    },
    limit,
    offset,
    order: [['remindAt', 'ASC']],
  });
  return toPage(result, { limit, offset });
}

function getTask(actor, id) {
  return loadTask(actor, id, ACTIONS.READ);
}

async function ensureProjectOwnedBy(ownerId, projectId) {
  if (projectId === null || projectId === undefined) {
    return;
  }
  const project = await Project.findOne({ where: { id: projectId, ownerId } });
  if (!project) {
    throw new NotFoundError(`Проект с id=${projectId} не найден среди проектов владельца задачи`);
  }
}

async function createTask(actor, input) {
  const attributes = { ...pickDefined(input, WRITABLE_FIELDS), ownerId: actor.id };
  ensureScheduledHasDueDate(attributes);
  await ensureContextOwnedBy(actor.id, attributes.contextId);
  await ensureProjectOwnedBy(actor.id, attributes.projectId);
  if (attributes.status === TASK_STATUS.DONE) {
    attributes.completedAt = new Date();
    attributes.previousStatus = null;
  }
  return Task.create(attributes, { fields: STORED_FIELDS });
}

async function updateTask(actor, id, input) {
  const task = await loadTask(actor, id, ACTIONS.UPDATE);
  const changes = pickDefined(input, WRITABLE_FIELDS);
  ensureScheduledHasDueDate({ ...task.get({ plain: true }), ...changes });
  await ensureContextOwnedBy(task.ownerId, changes.contextId);
  await ensureProjectOwnedBy(task.ownerId, changes.projectId);
  const patch = buildUpdatePatch(task, changes);
  return task.update(patch, { fields: STORED_FIELDS });
}

function replaceTask(actor, id, input) {
  return updateTask(actor, id, { ...FULL_UPDATE_DEFAULTS, ...input });
}

async function deleteTask(actor, id) {
  if (!hasRole(actor.role, ROLES.ADMIN)) {
    throw new ForbiddenError('Удалять задачи может только администратор', 'ADMIN_ONLY');
  }
  const task = await loadTask(actor, id, ACTIONS.DELETE);
  await task.destroy();
}

module.exports = {
  listTasks,
  listDueReminders,
  getTask,
  createTask,
  updateTask,
  replaceTask,
  deleteTask,
  ensureProjectOwnedBy,
};
