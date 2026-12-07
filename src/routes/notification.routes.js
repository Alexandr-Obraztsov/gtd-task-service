const { Router } = require('express');
const controller = require('../controllers/notification.controller');
const schemas = require('../validators/notification.validator');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');

const router = Router();

router.use(authenticate);

// read-all и unread-count объявляются раньше /:id (контракт C2).
router.get('/', validate(schemas.list), controller.list);
router.get('/unread-count', validate(schemas.unreadCount), controller.unreadCount);
router.patch('/read-all', validate(schemas.readAll), controller.readAll);
router.patch('/:id/read', validate(schemas.markRead), controller.markRead);
router.delete('/:id', validate(schemas.remove), controller.remove);

module.exports = router;
