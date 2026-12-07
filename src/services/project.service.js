const { Op } = require('sequelize');
const { sequelize, Task, Project } = require('../models');
const { PROJECT_STATUS } = require('../models/project.model');
const { TASK_STATUS } = require('../utils/taskStatus');
const { pickDefined } = require('../utils/object');
const { toPage } = require('../utils/pagination');
const { ACTIONS, resolveOwnerScope, loadAccessible } = require('./accessPolicy');

const RESOURCE_TYPE = 'Project';
const WRITABLE_FIELDS = Object.freeze(['name', 'description', 'status']);
const LIST_ORDER = Object.freeze([['name', 'ASC'], ['id', 'ASC']]);
const NEXT_ACTION_ORDER = Object.freeze([['dueDate', 'ASC NULLS LAST'], ['id', 'ASC']]);
const EMPTY_STATS = Object.freeze({ total: 0, done: 0, active: 0, nextActionId: null, nextActionTitle: null });

function loadProject(actor, id, action) {
  return loadAccessible(Project, id, actor, action, RESOURCE_TYPE);
}

// Статистика страницы считается одним-двумя запросами (без N+1): агрегат
// total/done одним GROUP BY и первая next-задача одним отсортированным запросом.
async function buildStatsMap(projectIds) {
  const ids = [...new Set(projectIds.filter((value) => value !== null && value !== undefined))];
  const stats = new Map(ids.map((projectId) => [projectId, { ...EMPTY_STATS }]));
  if (!ids.length) {
    return stats;
  }

  const [aggregates, nextActions] = await Promise.all([
    Task.findAll({
      where: { projectId: { [Op.in]: ids } },
      attributes: [
        'projectId',
        [sequelize.literal('COUNT(*)'), 'total'],
        [sequelize.literal("COUNT(CASE WHEN status = 'done' THEN 1 END)"), 'done'],
      ],
      group: ['Task.projectId'],
      raw: true,
    }),
    Task.findAll({
      where: { projectId: { [Op.in]: ids }, status: TASK_STATUS.NEXT },
      attributes: ['id', 'title', 'projectId'],
      order: NEXT_ACTION_ORDER,
    }),
  ]);

  for (const row of aggregates) {
    const projectStats = stats.get(row.projectId);
    const total = Number(row.total);
    const done = Number(row.done);
    Object.assign(projectStats, { total, done, active: total - done });
  }
  for (const task of nextActions) {
    const projectStats = stats.get(task.projectId);
    if (projectStats.nextActionId === null) {
      projectStats.nextActionId = task.id;
      projectStats.nextActionTitle = task.title;
    }
  }
  return stats;
}

async function withStats(project) {
  const statsMap = await buildStatsMap([project.id]);
  return { ...project.toJSON(), stats: statsMap.get(project.id) };
}

// Правила перехода по статусам (контракт C2): вход в done фиксирует completedAt,
// выход из done обнуляет его.
function buildStatusPatch(project, changes) {
  const patch = { ...changes };
  const oldStatus = project.status;
  const newStatus = patch.status !== undefined ? patch.status : oldStatus;

  if (newStatus === PROJECT_STATUS.DONE && oldStatus !== PROJECT_STATUS.DONE) {
    patch.completedAt = new Date();
  } else if (newStatus !== PROJECT_STATUS.DONE && oldStatus === PROJECT_STATUS.DONE) {
    patch.completedAt = null;
  }
  return patch;
}

async function listProjects(actor, { ownerId, status, limit, offset }) {
  const scopedOwnerId = resolveOwnerScope(actor, ownerId, RESOURCE_TYPE);
  const where = scopedOwnerId === undefined ? {} : { ownerId: scopedOwnerId };
  if (status !== undefined) {
    where.status = status;
  }
  const result = await Project.findAndCountAll({ where, limit, offset, order: LIST_ORDER });
  const statsMap = await buildStatsMap(result.rows.map((project) => project.id));
  const items = result.rows.map((project) => ({ ...project.toJSON(), stats: statsMap.get(project.id) }));
  return toPage({ rows: items, count: result.count }, { limit, offset });
}

async function getProject(actor, id) {
  const project = await loadProject(actor, id, ACTIONS.READ);
  return withStats(project);
}

async function createProject(actor, input) {
  const attributes = { ...pickDefined(input, WRITABLE_FIELDS), ownerId: actor.id };
  if (attributes.status === PROJECT_STATUS.DONE) {
    attributes.completedAt = new Date();
  }
  const project = await Project.create(attributes, { fields: [...WRITABLE_FIELDS, 'ownerId', 'completedAt'] });
  return withStats(project);
}

async function updateProject(actor, id, input) {
  const project = await loadProject(actor, id, ACTIONS.UPDATE);
  const patch = buildStatusPatch(project, pickDefined(input, WRITABLE_FIELDS));
  await project.update(patch, { fields: [...WRITABLE_FIELDS, 'completedAt'] });
  return withStats(project);
}

async function deleteProject(actor, id) {
  const project = await loadProject(actor, id, ACTIONS.DELETE);
  await project.destroy();
}

module.exports = {
  listProjects,
  getProject,
  createProject,
  updateProject,
  deleteProject,
  buildStatsMap,
};
