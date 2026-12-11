const cors = require('cors');
const config = require('../config/env');
const { ForbiddenError } = require('../utils/errors');
const { SECURITY_EVENTS, reportSuspiciousRequest } = require('../utils/securityEvents');

const allowedOrigins = new Set(config.corsOrigins);

const CORS_OPTIONS = Object.freeze({
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
});

function isSameOrigin(req, origin) {
  const host = req.get('x-forwarded-host') || req.get('host');
  if (!host || !origin) {
    return false;
  }
  try {
    const parsed = new URL(origin);
    return parsed.host === host && (parsed.protocol === 'https:' || parsed.protocol === 'http:');
  } catch {
    return false;
  }
}

function resolveCorsOptions(req, callback) {
  const origin = req.get('origin');
  if (origin && !allowedOrigins.has(origin) && !isSameOrigin(req, origin)) {
    reportSuspiciousRequest(SECURITY_EVENTS.CORS_ORIGIN_REJECTED, req, { origin });
    callback(new ForbiddenError('Источник запроса не разрешён политикой CORS', 'CORS_REJECTED'));
    return;
  }
  callback(null, { ...CORS_OPTIONS, origin: Boolean(origin) });
}

module.exports = cors(resolveCorsOptions);
