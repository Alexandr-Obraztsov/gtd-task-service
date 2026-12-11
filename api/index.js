require('pg');

let cachedApp = null;
let readyPromise = null;
let loadError = null;

function getApp() {
  if (!cachedApp && !loadError) {
    try {
      const { initSentry } = require('../src/utils/sentry');
      initSentry();
      const createApp = require('../src/app');
      cachedApp = createApp();
    } catch (error) {
      loadError = error;
    }
  }
  if (loadError) throw loadError;
  return cachedApp;
}

function ensureReady() {
  if (!readyPromise) {
    const { syncDatabase } = require('../src/models');
    readyPromise = syncDatabase().catch((error) => {
      readyPromise = null;
      throw error;
    });
  }
  return readyPromise;
}

module.exports = async (req, res) => {
  try {
    const app = getApp();
    await ensureReady();
    if (typeof req.url === 'string' && req.url.startsWith('/api')) {
      req.url = req.url.replace(/^\/api/, '') || '/';
    }
    return app(req, res);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('VERCEL_API_ERROR:', error);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
};
