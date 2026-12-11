let sanitizeHtml = null;
try {
  sanitizeHtml = require('sanitize-html');
} catch (error) {
  if (error.code !== 'ERR_REQUIRE_ESM') {
    throw error;
  }
}

const STRIP_ALL_TAGS = Object.freeze({
  allowedTags: [],
  allowedAttributes: {},
  disallowedTagsMode: 'discard',
});

const UNSANITIZED_KEYS = new Set(['password']);

function stripTagsFallback(text) {
  return String(text)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '');
}

function stripTags(text) {
  if (sanitizeHtml) {
    return sanitizeHtml(text, STRIP_ALL_TAGS);
  }
  return stripTagsFallback(text);
}

function sanitizeValue(value, key) {
  if (UNSANITIZED_KEYS.has(key)) {
    return value;
  }
  if (typeof value === 'string') {
    return stripTags(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [entryKey, sanitizeValue(entryValue, entryKey)]),
    );
  }
  return value;
}

module.exports = { stripTags, sanitizeValue };
