const { DataTypes, Model } = require('sequelize');

const NOTIFICATION_TYPE = Object.freeze({
  REMINDER: 'reminder',
  DUE: 'due',
});

const NOTIFICATION_TYPE_VALUES = Object.freeze(Object.values(NOTIFICATION_TYPE));

class Notification extends Model {}

function initNotificationModel(sequelize) {
  Notification.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      ownerId: { type: DataTypes.INTEGER, allowNull: false },
      taskId: { type: DataTypes.INTEGER, allowNull: true },
      type: {
        type: DataTypes.ENUM(...NOTIFICATION_TYPE_VALUES),
        allowNull: false,
      },
      title: { type: DataTypes.STRING(200), allowNull: false },
      message: { type: DataTypes.STRING(500), allowNull: false },
      fireFor: { type: DataTypes.DATE, allowNull: true },
      readAt: { type: DataTypes.DATE, allowNull: true },
    },
    {
      sequelize,
      modelName: 'Notification',
      tableName: 'notifications',
      updatedAt: false,
      indexes: [
        { unique: true, fields: ['taskId', 'type', 'fireFor'] },
        { fields: ['ownerId', 'readAt'] },
        { fields: ['ownerId', 'createdAt'] },
      ],
    },
  );
  return Notification;
}

module.exports = { Notification, initNotificationModel, NOTIFICATION_TYPE, NOTIFICATION_TYPE_VALUES };
