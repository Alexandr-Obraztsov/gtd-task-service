const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../src/config/env');
const { createMailer } = require('../src/reminder/mailer');
const { startSmtpServer } = require('./helpers/smtp');

// createMailer | случаи | названия тестов
// transport=log | письмо дописано в mail.log в заданном каталоге | «log: дописывает письмо в mail.log…»
// transport=log | тема для due — «Наступил срок» | «log: тема письма для срока…»
// transport=log | без PUBLIC_APP_URL ссылки в тексте нет | «log: без PUBLIC_APP_URL…»
// transport=none | sendReminder возвращает skipped, файл не создаётся | «none: письма отключены…»
// transport=smtp | конверт, тема, текст со ссылкой, html с экранированием | «smtp: письмо доставляется…»
// transport=smtp | возвращается результат отправки | «smtp: возвращает результат отправки»
// transport=smtp | недоступный сервер — sendReminder бросает ошибку | «smtp: недоступный сервер…»
// transport=smtp | auth не задаётся при пустом SMTP_USER и задаётся при заполненном | «smtp: auth…»

const FIRE_FOR = new Date('2030-03-01T10:00:00.000Z');
const LETTER = {
  to: 'owner@jest.gtd.test',
  taskTitle: 'Тестовая задача',
  message: 'Напоминание: Тестовая задача',
  fireFor: FIRE_FOR,
  taskId: 42,
};

// Каталог для mail.log — свой на каждый log-тест, чтобы письма друг друга не пересекали.
const logDirs = [];

function newLogDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gtd-mailer-test-'));
  logDirs.push(dir);
  return dir;
}

function mailerWith(reminderOverrides = {}, configOverrides = {}) {
  return createMailer({
    ...config,
    ...configOverrides,
    reminder: { ...config.reminder, ...reminderOverrides },
  });
}

let smtp;

beforeAll(async () => {
  smtp = await startSmtpServer();
});

afterAll(async () => {
  await smtp.stop();
  for (const dir of logDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('transport=log', () => {
  test('дописывает письмо в mail.log в заданном каталоге', async () => {
    const logDir = newLogDir();
    const mailer = mailerWith({ mailTransport: 'log' }, { logDir });
    const result = await mailer.sendReminder(LETTER);
    expect(result.skipped).toBeUndefined();
    expect(result.logged).toBe(true);

    const logFile = path.join(logDir, 'mail.log');
    expect(mailer.transport.logFile).toBe(logFile);
    const content = fs.readFileSync(logFile, 'utf8');
    expect(content).toContain('To: owner@jest.gtd.test');
    expect(content).toContain('Subject: GTD Tasks: Напоминание — Тестовая задача');
    expect(content).toContain('Напоминание: Тестовая задача');
    expect(content).toContain('Когда: 01.03.2030, 10:00:00 UTC');
    expect(content).toContain(`Открыть задачу: ${config.reminder.publicAppUrl}/tasks/42`);
  });

  test('тема письма для срока — «Наступил срок»', async () => {
    const logDir = newLogDir();
    const mailer = mailerWith({ mailTransport: 'log' }, { logDir });
    await mailer.sendReminder({ ...LETTER, message: 'Наступил срок: Тестовая задача' });
    const content = fs.readFileSync(path.join(logDir, 'mail.log'), 'utf8');
    expect(content).toContain('Subject: GTD Tasks: Наступил срок — Тестовая задача');
  });

  test('без PUBLIC_APP_URL ссылки в тексте нет', async () => {
    const logDir = newLogDir();
    const mailer = mailerWith({ mailTransport: 'log', publicAppUrl: '' }, { logDir });
    await mailer.sendReminder(LETTER);
    const content = fs.readFileSync(path.join(logDir, 'mail.log'), 'utf8');
    expect(content).not.toContain('Открыть задачу:');
    expect(content).not.toContain('/tasks/');
  });
});

describe('transport=none', () => {
  test('письма отключены: sendReminder возвращает skipped и ничего не пишет', async () => {
    const logDir = newLogDir();
    const mailer = mailerWith({ mailTransport: 'none' }, { logDir });
    expect(mailer.transport).toBeNull();
    await expect(mailer.sendReminder(LETTER)).resolves.toEqual({ skipped: true });
    expect(fs.existsSync(path.join(logDir, 'mail.log'))).toBe(false);
  });
});

describe('transport=smtp', () => {
  test('письмо доставляется на локальный SMTP: конверт, тема, текст со ссылкой, html с экранированием', async () => {
    const mailer = mailerWith({
      mailTransport: 'smtp',
      smtp: { ...config.reminder.smtp, host: '127.0.0.1', port: smtp.port, secure: false, user: '', pass: '' },
    });
    const result = await mailer.sendReminder({
      to: 'escaped@jest.gtd.test',
      taskTitle: 'Задача <b>&версия</b>',
      message: 'Напоминание: Задача <b>&версия</b>',
      fireFor: FIRE_FOR,
      taskId: 42,
    });
    expect(result.messageId).toBeTruthy();
    expect(smtp.messages).toHaveLength(1);
    const letter = smtp.messages[0];
    expect(letter.envelope.from).toBe('no-reply@gtd.local');
    expect(letter.envelope.to).toEqual(['escaped@jest.gtd.test']);
    expect(letter.subject).toBe('GTD Tasks: Напоминание — Задача <b>&версия</b>');
    expect(letter.text).toContain('Напоминание: Задача <b>&версия</b>');
    expect(letter.text).toContain('Когда: 01.03.2030, 10:00:00 UTC');
    expect(letter.text).toContain(`Открыть задачу: ${config.reminder.publicAppUrl}/tasks/42`);
    // HTML-версия: текст экранирован, ссылка — рабочая.
    expect(letter.html).toContain('&lt;b&gt;&amp;версия&lt;/b&gt;');
    expect(letter.html).not.toContain('<b>&');
    expect(letter.html).toContain(`href="${config.reminder.publicAppUrl}/tasks/42"`);
  });

  test('auth не задаётся при пустом SMTP_USER и задаётся при заполненном', () => {
    const withoutUser = mailerWith({
      mailTransport: 'smtp',
      smtp: { host: 'smtp.example.test', port: 2525, secure: false, user: '', pass: '' },
    });
    expect(withoutUser.transport.options.host).toBe('smtp.example.test');
    expect(withoutUser.transport.options.port).toBe(2525);
    expect(withoutUser.transport.options.secure).toBe(false);
    expect(withoutUser.transport.options.auth).toBeUndefined();

    const withUser = mailerWith({
      mailTransport: 'smtp',
      smtp: { host: 'smtp.example.test', port: 465, secure: true, user: 'bot', pass: 'пароль' },
    });
    expect(withUser.transport.options.auth).toEqual({ user: 'bot', pass: 'пароль' });
  });

  test('недоступный сервер — sendReminder бросает ошибку', async () => {
    const mailer = mailerWith({
      mailTransport: 'smtp',
      smtp: { ...config.reminder.smtp, host: '127.0.0.1', port: 1, secure: false, user: '', pass: '' },
    });
    await expect(mailer.sendReminder(LETTER)).rejects.toThrow();
  });
});
