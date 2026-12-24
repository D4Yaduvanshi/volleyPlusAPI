const express = require('express');
const helmet = require('helmet');
const swaggerUi = require('swagger-ui-express');
const { createAuthRouter } = require('./routes/auth');
const { HttpError } = require('./errors');
const openapi = require('./openapi');

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createApp({ pool, authConfig }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '16kb' }));
  app.use((req, _res, next) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) req.body = {};
    next();
  });

  app.get('/', (_req, res) => res.json({ status: 'ok' }));
  app.get('/healthz', asyncRoute(async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', database: 'ok' });
    } catch {
      throw new HttpError(503, 'Database unavailable');
    }
  }));
  app.use(
    '/docs',
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'script-src': ["'self'", "'unsafe-inline'"],
          'style-src': ["'self'", "'unsafe-inline'"]
        }
      }
    }),
    swaggerUi.serve,
    swaggerUi.setup(openapi)
  );
  app.get('/openapi.json', (_req, res) => res.json(openapi));
  app.use('/auth', createAuthRouter({ pool, config: authConfig }));

  app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && 'body' in error) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
    if (error.status === 503 && error.message === 'Database unavailable') {
      console.error('Database health check failed');
      return res.status(503).json({ error: 'Database unavailable' });
    }
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status >= 500) console.error(error);
    const message = status === 500 ? 'Internal server error' : error.message;
    return res.status(status).json({ error: message });
  });
  return app;
}

module.exports = { createApp };
