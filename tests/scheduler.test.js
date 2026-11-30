const { ReminderScheduler } = require('../src/reminder/scheduler');

// ReminderScheduler | случай | название теста
// start() | проход выполняется по интервалу на ложных таймерах | «start запускает проходы по интервалу»
// stop() | интервал очищается, проходов больше нет | «stop очищает интервал…»
// tick() во время текущего прохода | второй проход не запускается | «tick не запускает новый проход…»
// stop() во время текущего прохода | дождавшись, проход завершается | «stop ждёт завершения текущего прохода»
// processDue бросает ошибку | ошибка ловится и журналируется | «ошибки прохода ловятся и журналируются»
// intervalSeconds = 0 | конструктор отклоняет | «intervalSeconds меньше 1 отклоняется»

const OK_RESULT = { created: [], emailsSent: 0, errors: [] };

function stubLogger() {
  return { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
}

// processDue с задержкой на ложном таймере; по завершении ставит флаг.
function slowProcessDue(delayMs) {
  let completed = false;
  const fn = jest.fn(async () => {
    await new Promise((resolve) => setTimeout(() => {
      completed = true;
      resolve();
    }, delayMs));
    return OK_RESULT;
  });
  fn.isCompleted = () => completed;
  return fn;
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('ReminderScheduler', () => {
  test('start запускает проходы по интервалу', async () => {
    const processDue = jest.fn(async () => OK_RESULT);
    const scheduler = new ReminderScheduler({ intervalSeconds: 1, logger: stubLogger(), processDue });
    scheduler.start();
    await jest.advanceTimersByTimeAsync(2500);
    expect(processDue).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  test('stop очищает интервал: после остановки проходов нет', async () => {
    const processDue = jest.fn(async () => OK_RESULT);
    const scheduler = new ReminderScheduler({ intervalSeconds: 1, logger: stubLogger(), processDue });
    scheduler.start();
    await jest.advanceTimersByTimeAsync(1000);
    expect(processDue).toHaveBeenCalledTimes(1);
    await scheduler.stop();
    await jest.advanceTimersByTimeAsync(10_000);
    expect(processDue).toHaveBeenCalledTimes(1);
    // Повторная остановка безопасна.
    await scheduler.stop();
  });

  test('tick не запускает новый проход, пока предыдущий не закончился', async () => {
    let firstDone = false;
    const processDue = jest.fn()
      // Первый проход медленный (задержка на ложном таймере), второй — мгновенный.
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(() => {
          firstDone = true;
          resolve();
        }, 100));
        return OK_RESULT;
      })
      .mockImplementationOnce(async () => OK_RESULT);
    const scheduler = new ReminderScheduler({ intervalSeconds: 60, logger: stubLogger(), processDue });

    const first = scheduler.tick();
    // Второй вызов во время текущего прохода не запускает новый.
    await expect(scheduler.tick()).resolves.toBeNull();
    expect(processDue).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(100);
    await expect(first).resolves.toEqual(OK_RESULT);
    expect(firstDone).toBe(true);
    expect(processDue).toHaveBeenCalledTimes(1);

    // Предыдущий проход закончился — новый запуск проходит.
    await expect(scheduler.tick()).resolves.toEqual(OK_RESULT);
    expect(processDue).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  test('stop ждёт завершения текущего прохода', async () => {
    const processDue = slowProcessDue(100);
    const scheduler = new ReminderScheduler({ intervalSeconds: 60, logger: stubLogger(), processDue });
    scheduler.tick();
    await jest.advanceTimersByTimeAsync(50);
    expect(processDue.isCompleted()).toBe(false);

    const stopping = scheduler.stop();
    // Таймер текущего прохода должен успеть сработать, пока stop() его ждёт.
    await jest.advanceTimersByTimeAsync(100);
    await stopping;
    expect(processDue.isCompleted()).toBe(true);
  });

  test('ошибки прохода ловятся и журналируются', async () => {
    const logger = stubLogger();
    const processDue = jest.fn(async () => {
      throw new Error('база недоступна');
    });
    const scheduler = new ReminderScheduler({ intervalSeconds: 1, logger, processDue });
    scheduler.start();
    await jest.advanceTimersByTimeAsync(1000);
    expect(processDue).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith('reminder_tick_failed', expect.objectContaining({ message: 'база недоступна' }));
    await scheduler.stop();
  });

  test('intervalSeconds меньше 1 отклоняется', () => {
    expect(() => new ReminderScheduler({ intervalSeconds: 0, logger: stubLogger() })).toThrow('intervalSeconds');
    expect(() => new ReminderScheduler({ intervalSeconds: 1.5, logger: stubLogger() })).toThrow('intervalSeconds');
  });
});
