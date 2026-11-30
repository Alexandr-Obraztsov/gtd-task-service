const { DataTypes, Model } = require('sequelize');

const PROJECT_STATUS = Object.freeze({
  ACTIVE: 'active',
  SOMEDAY: 'someday',
  DONE: 'done',
});

const PROJECT_STATUS_VALUES = Object.freeze(Object.values(PROJECT_STATUS));

const PUBLIC_FIELDS = Object.freeze([
  'id',
  'ownerId',
  'name',
  'description',
  'status',
  'completedAt',
  'createdAt',
  'updatedAt',
]);

class Project extends Model {
  toJSON() {
    const values = this.get({ plain: true });
    return Object.fromEntries(PUBLIC_FIELDS.map((field) => [field, values[field]]));
  }
}

function initProjectModel(sequelize) {
  Project.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      ownerId: { type: DataTypes.INTEGER, allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
      status: {
        type: DataTypes.ENUM(...PROJECT_STATUS_VALUES),
        allowNull: false,
        defaultValue: PROJECT_STATUS.ACTIVE,
      },
      completedAt: { type: DataTypes.DATE, allowNull: true },
    },
    {
      sequelize,
      modelName: 'Project',
      tableName: 'projects',
      indexes: [{ fields: ['ownerId', 'status'] }],
    },
  );
  return Project;
}

module.exports = { Project, initProjectModel, PROJECT_STATUS, PROJECT_STATUS_VALUES };
