const reviewService = require('../services/review.service');

async function weekly(req, res) {
  res.status(200).json(await reviewService.getWeeklyReview(req.actor));
}

module.exports = { weekly };
