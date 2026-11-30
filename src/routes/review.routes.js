const { Router } = require('express');
const controller = require('../controllers/review.controller');
const schemas = require('../validators/review.validator');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');

const router = Router();

router.use(authenticate);

router.get('/weekly', validate(schemas.weekly), controller.weekly);

module.exports = router;
