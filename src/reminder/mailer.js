const fs = require('node:fs/promises');
const path = require('node:path');
const nodemailer = require('nodemailer');

const MAIL_LOG_NAME = 'mail.log';
const REMINDER_KIND = 'Напоминание';
const DUE_KIND = 'Наступил срок';

// Тема по типу уведомления: «Напоминание: …» → Напоминание, «Наступил срок: …» → Наступил срок.
function subjectKind(message) {
  return String(message).startsWith(`${DUE_KIND}:`) ? DUE_KIND : REMINDER_KIND;
}

function buildSubject(letter) {
  return `GTD Tasks: ${subjectKind(letter.message)} — ${letter.taskTitle}`;
}

function buildLink(config, letter) {
  if (!config.reminder.publicAppUrl || letter.taskId === undefined || letter.taskId === null) {
    return null;
  }
  return `${config.reminder.publicAppUrl}/tasks/${letter.taskId}`;
}

function formatFireFor(fireFor) {
  if (fireFor === undefined || fireFor === null) {
    return '';
  }
  const date = fireFor instanceof Date ? fireFor : new Date(fireFor);
  if (Number.isNaN(date.getTime())) {
    return String(fireFor);
  }
  // Часовой пояс фиксированный (UTC), чтобы письма и тесты не зависели от машины.
  return `${date.toLocaleString('ru-RU', { timeZone: 'UTC', hour12: false })} UTC`;
}

function buildText(config, letter) {
  const lines = [letter.message, `Когда: ${formatFireFor(letter.fireFor)}`];
  const link = buildLink(config, letter);
  if (link) {
    lines.push('', `Открыть задачу: ${link}`);
  }
  return lines.join('\n');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildHtml(config, letter) {
  const link = buildLink(config, letter);
  const parts = [
    `<p>${escapeHtml(letter.message)}</p>`,
    `<p>Когда: ${escapeHtml(formatFireFor(letter.fireFor))}</p>`,
  ];
  if (link) {
    parts.push(`<p><a href="${escapeHtml(link)}">Открыть задачу</a></p>`);
  }
  return parts.join('');
}

// Транспорт log: тот же текст письма дописывается в mail.log в каталоге LOG_DIR —
// для локальной разработки без SMTP-сервера.
async function writeMailLog(logFile, letter, subject, text, html) {
  const block = [
    `[${new Date().toISOString()}]`,
    `To: ${letter.to}`,
    `Subject: ${subject}`,
    text,
    `HTML: ${html}`,
    '---',
    '',
  ];
  await fs.appendFile(logFile, `${block.join('\n')}\n`, 'utf8');
}

async function sendViaSmtp(transport, config, letter) {
  return transport.sendMail({
    from: config.reminder.mailFrom,
    to: letter.to,
    subject: buildSubject(letter),
    text: buildText(config, letter),
    html: buildHtml(config, letter),
  });
}

// Фабрика канала доставки напоминаний. TRANSPORT из REMINDER_MAIL_TRANSPORT:
// «log» — файл mail.log в LOG_DIR, «smtp» — nodemailer, «none» — письма отключены.
function createMailer(config) {
  const { mailTransport } = config.reminder;

  if (mailTransport === 'none') {
    return {
      transport: null,
      sendReminder: async () => ({ skipped: true }),
    };
  }

  if (mailTransport === 'log') {
    const logFile = path.join(config.logDir, MAIL_LOG_NAME);
    return {
      transport: Object.freeze({ name: 'log', logFile }),
      sendReminder: async (letter) => {
        const subject = buildSubject(letter);
        const text = buildText(config, letter);
        const html = buildHtml(config, letter);
        await writeMailLog(logFile, letter, subject, text, html);
        return { logged: true, logFile };
      },
    };
  }

  const { host, port, secure, user, pass } = config.reminder.smtp;
  // auth передаётся только когда SMTP_USER не пуст: многие серверы без него дают ошибку аутентификации.
  const transport = nodemailer.createTransport({
    host,
    port,
    secure,
    ...(user ? { auth: { user, pass } } : {}),
  });
  return {
    transport,
    sendReminder: (letter) => sendViaSmtp(transport, config, letter),
  };
}

module.exports = { createMailer, buildText, buildSubject, formatFireFor, MAIL_LOG_NAME };
