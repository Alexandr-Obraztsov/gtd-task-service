const { SMTPServer } = require('smtp-server');

// Минимальный разбор письма из сырого потока SMTP (без mailparser — новых
// зависимостей нет). Nodemailer шлёт: свёрнутые encoded-words в Subject,
// multipart/alternative, text/plain чаще base64, text/html — quoted-printable.

function parseHeaders(block) {
  const headers = {};
  let currentKey = null;
  for (const line of block.split('\n')) {
    if (/^[ \t]/.test(line) && currentKey !== null) {
      // Свёрнутый заголовок: продолжение на следующей строке.
      headers[currentKey] = `${headers[currentKey]} ${line.trim()}`;
      continue;
    }
    const separator = line.indexOf(':');
    if (separator > 0) {
      currentKey = line.slice(0, separator).trim().toLowerCase();
      headers[currentKey] = line.slice(separator + 1).trim();
    }
  }
  return headers;
}

function decodeEncodedWords(value) {
  // Пробел между смежными encoded-words — артефакт свёртки заголовка, при
  // декодировании он не переносится в текст (RFC 2047).
  const joined = value.replace(/\?=[ \t\r\n]+=\?/g, '?==?');
  return joined.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset, encoding, data) => {
    if (encoding.toLowerCase() === 'b') {
      return Buffer.from(data, 'base64').toString('utf8');
    }
    // Q-кодирование: подчёркивание — пробел, остальные спецсимволы — =XX.
    const bytes = data
      .replaceAll('_', ' ')
      .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
    return Buffer.from(bytes, 'latin1').toString('utf8');
  });
}

function decodeQuotedPrintable(text) {
  const cleaned = text.replace(/=\r?\n/g, '');
  const bytes = [];
  let index = 0;
  while (index < cleaned.length) {
    if (cleaned[index] === '=' && /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(index + 1, index + 3))) {
      bytes.push(Number.parseInt(cleaned.slice(index + 1, index + 3), 16));
      index += 3;
      continue;
    }
    bytes.push(cleaned.charCodeAt(index) & 0xFF);
    index += 1;
  }
  return Buffer.from(bytes).toString('utf8');
}

function decodeBody(body, encoding) {
  if (encoding === 'base64') {
    return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8');
  }
  if (encoding === 'quoted-printable') {
    return decodeQuotedPrintable(body);
  }
  return body;
}

function parseMessage(raw) {
  // Граница заголовков и тела — пустая строка; переводы строк бывают и \r\n, и \n.
  const headersMatch = /\r?\n\r?\n/.exec(raw);
  const headers = parseHeaders(raw.slice(0, headersMatch ? headersMatch.index : raw.length));
  const body = headersMatch ? raw.slice(headersMatch.index + headersMatch[0].length) : '';
  const subject = decodeEncodedWords(headers.subject || '');
  const contentType = headers['content-type'] || '';
  const boundary = /boundary="?([^";\r\n]+)"?/i.exec(contentType);
  let text = '';
  let html = '';
  if (boundary) {
    // Части разделяются строками --<boundary>, конец — --<boundary>--.
    const sections = body.split(new RegExp(`^--${boundary[1]}(?:--)?[ \\t]*\\r?$`, 'm'));
    for (const section of sections.slice(1, -1)) {
      const partHeadersMatch = /\r?\n\r?\n/.exec(section);
      if (!partHeadersMatch) {
        continue;
      }
      const partHeaders = parseHeaders(section.slice(0, partHeadersMatch.index));
      const partBody = section.slice(partHeadersMatch.index + partHeadersMatch[0].length).replace(/\r?\n$/, '');
      const decoded = decodeBody(partBody, (partHeaders['content-transfer-encoding'] || '7bit').toLowerCase());
      const partType = (partHeaders['content-type'] || '').toLowerCase();
      if (partType.startsWith('text/plain')) {
        text = decoded;
      }
      if (partType.startsWith('text/html')) {
        html = decoded;
      }
    }
  } else {
    text = decodeBody(body, (headers['content-transfer-encoding'] || '7bit').toLowerCase());
  }
  return { subject, text, html };
}

function buildEnvelope(session) {
  return {
    from: session.envelope.mailFrom ? session.envelope.mailFrom.address : null,
    to: session.envelope.rcptTo.map((recipient) => recipient.address),
  };
}

// Настоящий локальный SMTP-сервер на 127.0.0.1 со случайным портом (127.0.0.1:0).
// Принятые письма собираются как { envelope, subject, text, html }; остановка — stop()
// (в тестах вызывается из afterAll). STARTTLS отключён, чтобы nodemailer не поднимал TLS.
async function startSmtpServer() {
  const messages = [];
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    onData(stream, session, callback) {
      const chunks = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('error', callback);
      stream.on('end', () => {
        messages.push({ envelope: buildEnvelope(session), ...parseMessage(Buffer.concat(chunks).toString('utf8')) });
        callback();
      });
    },
  });
  await new Promise((resolve, reject) => {
    // SMTPServer не транслирует событие «listening» — ждём колбэк listen().
    server.listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  return {
    get port() {
      return server.server.address().port;
    },
    messages,
    async stop() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

module.exports = { startSmtpServer, parseMessage, decodeEncodedWords };
