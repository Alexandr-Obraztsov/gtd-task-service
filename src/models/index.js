const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const { User, initUserModel } = require('./user.model');
const { RefreshToken, initRefreshTokenModel } = require('./refreshToken.model');
const { Context, initContextModel } = require('./context.model');
const { Task, initTaskModel } = require('./task.model');
const { Project, initProjectModel } = require('./project.model');
const { Notification, initNotificationModel } = require('./notification.model');

initUserModel(sequelize);
initRefreshTokenModel(sequelize);
initContextModel(sequelize);
initTaskModel(sequelize);
initProjectModel(sequelize);
initNotificationModel(sequelize);

const CASCADE = { onDelete: 'CASCADE' };

User.hasMany(RefreshToken, { foreignKey: 'userId', as: 'refreshTokens', ...CASCADE });
RefreshToken.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(Context, { foreignKey: 'ownerId', as: 'contexts', ...CASCADE });
Context.belongsTo(User, { foreignKey: 'ownerId', as: 'owner' });

User.hasMany(Task, { foreignKey: 'ownerId', as: 'tasks', ...CASCADE });
Task.belongsTo(User, { foreignKey: 'ownerId', as: 'owner' });

Context.hasMany(Task, { foreignKey: 'contextId', as: 'tasks', onDelete: 'SET NULL' });
Task.belongsTo(Context, { foreignKey: 'contextId', as: 'context' });

User.hasMany(Project, { foreignKey: 'ownerId', as: 'projects', ...CASCADE });
Project.belongsTo(User, { foreignKey: 'ownerId', as: 'owner' });

Project.hasMany(Task, { foreignKey: 'projectId', as: 'tasks', onDelete: 'SET NULL' });
Task.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

User.hasMany(Notification, { foreignKey: 'ownerId', as: 'notifications', ...CASCADE });
Notification.belongsTo(User, { foreignKey: 'ownerId', as: 'owner' });

Task.hasMany(Notification, { foreignKey: 'taskId', as: 'notifications', onDelete: 'SET NULL' });
Notification.belongsTo(Task, { foreignKey: 'taskId', as: 'task' });

const ADDED_COLUMNS = Object.freeze([
  { table: 'contexts', column: 'isPublic', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'users', column: 'emailNotifications', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true } },
  {
    table: 'tasks',
    column: 'projectId',
    definition: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'projects', key: 'id' },
      onDelete: 'SET NULL',
    },
  },
  { table: 'tasks', column: 'completedAt', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'tasks', column: 'previousStatus', definition: { type: DataTypes.STRING, allowNull: true } },
  { table: 'tasks', column: 'waitingFor', definition: { type: DataTypes.STRING(200), allowNull: true } },
  { table: 'tasks', column: 'remindedAt', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'tasks', column: 'dueRemindedAt', definition: { type: DataTypes.DATE, allowNull: true } },
]);

async function ensureAddedColumns() {
  const queryInterface = sequelize.getQueryInterface();
  for (const { table, column, definition } of ADDED_COLUMNS) {
    if (!(await queryInterface.tableExists(table))) {
      continue;
    }
    const description = await queryInterface.describeTable(table);
    if (!description[column]) {
      await queryInterface.addColumn(table, column, definition);
    }
  }
}

// Колонки добавляются после sync: на существующей базе sync сначала создаёт
// недостающие таблицы (projects, notifications), поэтому задачи.projectId можно
// добавить сразу с внешним ключом references projects(id) ON DELETE SET NULL.
async function syncDatabase() {
  await sequelize.authenticate();
  await sequelize.sync();
  await ensureAddedColumns();
}

module.exports = { sequelize, syncDatabase, User, RefreshToken, Context, Task, Project, Notification };
