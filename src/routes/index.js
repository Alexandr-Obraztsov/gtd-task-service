const { Router } = require('express');
const validate = require('../middleware/validate');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const contextRoutes = require('./context.routes');
const projectRoutes = require('./project.routes');
const taskRoutes = require('./task.routes');
const notificationRoutes = require('./notification.routes');
const reviewRoutes = require('./review.routes');
const docsRoutes = require('./docs.routes');
const monitoringRoutes = require('./monitoring.routes');

const router = Router();

router.get('/health', validate(), (req, res) => {
  res.status(200).json({ status: 'ok' });
});

router.use(monitoringRoutes);
router.use('/api-docs', docsRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/contexts', contextRoutes);
router.use('/projects', projectRoutes);
router.use('/tasks', taskRoutes);
router.use('/notifications', notificationRoutes);
router.use('/review', reviewRoutes);

module.exports = router;
