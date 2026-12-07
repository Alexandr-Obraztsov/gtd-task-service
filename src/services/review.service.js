const { Op, fn, col } = require('sequelize');
const { Task, Project } = require('../models');
const { PROJECT_STATUS } = require('../models/project.model');
const { TASK_STATUS, TASK_STATUS_VALUES } = require('../utils/taskStatus');

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const STALE_WAITING_MS = 14 * 24 * 60 * 60 * 1000;
// Ограничения объёма обзора (контракт C2): списки задач — не более 20,
// списки проектов — не более 50.
const TASK_LIST_LIMIT = 20;
const PROJECT_LIST_LIMIT = 50;
const DUE_DATE_ORDER = Object.freeze([['dueDate', 'ASC'], ['id', 'ASC']]);
const PROJECT_ORDER = Object.freeze([['name', 'ASC'], ['id', 'ASC']]);

function buildCounts(rows) {
  const counts = Object.fromEntries(TASK_STATUS_VALUES.map((status) => [status, 0]));
  for (const row of rows) {
    counts[row.status] = Number(row.total);
  }
  return counts;
}

async function countTasksByStatus(ownerId) {
  const rows = await Task.findAll({
    where: { ownerId },
    attributes: ['status', [fn('COUNT', col('id')), 'total']],
    group: ['status'],
    raw: true,
  });
  return buildCounts(rows);
}

function countCompletedLastWeek(ownerId, from, to) {
  return Task.count({ where: { ownerId, completedAt: { [Op.gte]: from, [Op.lte]: to } } });
}

function listOverdueTasks(ownerId, now) {
  return Task.findAll({
    where: { ownerId, status: { [Op.ne]: TASK_STATUS.DONE }, dueDate: { [Op.lt]: now } },
    order: DUE_DATE_ORDER,
    limit: TASK_LIST_LIMIT,
  });
}

function listDueSoonTasks(ownerId, now) {
  const to = new Date(now.getTime() + WEEK_MS);
  return Task.findAll({
    where: { ownerId, status: { [Op.ne]: TASK_STATUS.DONE }, dueDate: { [Op.gte]: now, [Op.lte]: to } },
    order: DUE_DATE_ORDER,
    limit: TASK_LIST_LIMIT,
  });
}

function listStaleWaitingTasks(ownerId, now) {
  return Task.findAll({
    where: {
      ownerId,
      status: TASK_STATUS.WAITING,
      updatedAt: { [Op.lt]: new Date(now.getTime() - STALE_WAITING_MS) },
    },
    order: [['updatedAt', 'ASC'], ['id', 'ASC']],
    limit: TASK_LIST_LIMIT,
  });
}

// Для активных проектов считаем незавершённые задачи и наличие next одним
// запросом на группу: проект без незавершённых или с next в обзор не попадает.
async function listProjectsWithoutNext(ownerId) {
  const unfinishedRows = await Task.findAll({
    where: { ownerId, status: { [Op.ne]: TASK_STATUS.DONE }, projectId: { [Op.ne]: null } },
    attributes: ['projectId', [fn('COUNT', col('id')), 'total']],
    group: ['projectId'],
    raw: true,
  });
  const unfinishedByProject = new Map(unfinishedRows.map((row) => [row.projectId, Number(row.total)]));

  const nextRows = await Task.findAll({
    where: { ownerId, status: TASK_STATUS.NEXT, projectId: { [Op.ne]: null } },
    attributes: ['projectId'],
    group: ['projectId'],
    raw: true,
  });
  const projectsWithNext = new Set(nextRows.map((row) => row.projectId));

  // Порядок обоих списков проектов задаёт SQL (ORDER BY name ASC, id ASC), как
  // в listSomedayProjects и GET /projects: сортировка в JS сравнивает строки по
  // кодам символов и на другой коллации базы разошлась бы с SQL-порядком.
  const activeProjects = await Project.findAll({
    where: { ownerId, status: PROJECT_STATUS.ACTIVE },
    order: PROJECT_ORDER,
  });

  return activeProjects
    .filter((project) => {
      const active = unfinishedByProject.get(project.id) ?? 0;
      return active > 0 && !projectsWithNext.has(project.id);
    })
    .map((project) => ({ id: project.id, name: project.name, active: unfinishedByProject.get(project.id) }))
    .slice(0, PROJECT_LIST_LIMIT);
}

function listSomedayProjects(ownerId) {
  return Project.findAll({
    where: { ownerId, status: PROJECT_STATUS.SOMEDAY },
    attributes: ['id', 'name', 'description'],
    order: PROJECT_ORDER,
    limit: PROJECT_LIST_LIMIT,
  });
}

async function getWeeklyReview(actor, { now = new Date() } = {}) {
  const to = now;
  const from = new Date(to.getTime() - WEEK_MS);
  const ownerId = actor.id;

  const [counts, completedLastWeek, overdue, dueSoon, staleWaiting, projectsWithoutNext, someday] =
    await Promise.all([
      countTasksByStatus(ownerId),
      countCompletedLastWeek(ownerId, from, to),
      listOverdueTasks(ownerId, to),
      listDueSoonTasks(ownerId, to),
      listStaleWaitingTasks(ownerId, to),
      listProjectsWithoutNext(ownerId),
      listSomedayProjects(ownerId),
    ]);

  return {
    generatedAt: to.toISOString(),
    period: { from: from.toISOString(), to: to.toISOString() },
    counts,
    completedLastWeek,
    overdue,
    dueSoon,
    projectsWithoutNext,
    staleWaiting,
    someday,
  };
}

module.exports = { getWeeklyReview };
