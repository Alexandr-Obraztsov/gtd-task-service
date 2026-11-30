const { processDueReminders } = require('./reminder.service');
const { logger: defaultLogger } = require('../utils/logger');

// Фоновый опрос наступивших напоминаний. Пока идёт текущий проход,
// tick() не запускает новый — наложений нет. Ошибки прохода ловятся и журналируются.
class ReminderScheduler {
  constructor({ intervalSeconds, logger = defaultLogger, processDue = processDueReminders } = {}) {
    if (!Number.isInteger(intervalSeconds) || intervalSeconds < 1) {
      throw new Error('intervalSeconds должен быть целым числом не менее 1');
    }
    this.intervalSeconds = intervalSeconds;
    this.logger = logger;
    this.processDue = processDue;
    this.timer = null;
    this.currentRun = null;
  }

  start() {
    if (this.timer) {
      return this;
    }
    this.timer = setInterval(() => {
      this.tick();
    }, this.intervalSeconds * 1000);
    this.logger.info('reminder_scheduler_started', { intervalSeconds: this.intervalSeconds });
    return this;
  }

  // Очищает интервал и ждёт завершения текущего прохода.
  async stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.logger.info('reminder_scheduler_stopped', { intervalSeconds: this.intervalSeconds });
    }
    if (this.currentRun) {
      await this.currentRun;
    }
    return this;
  }

  async tick() {
    if (this.currentRun) {
      return null;
    }
    const run = Promise.resolve()
      .then(() => this.processDue({ now: new Date() }))
      .then((result) => {
        this.logger.info('reminder_tick_completed', {
          created: result.created.length,
          emailsSent: result.emailsSent,
          errors: result.errors.length,
        });
        return result;
      })
      .catch((error) => {
        this.logger.error('reminder_tick_failed', { message: error.message, stack: error.stack });
        return null;
      });
    this.currentRun = run.finally(() => {
      this.currentRun = null;
    });
    return this.currentRun;
  }
}

module.exports = { ReminderScheduler };
