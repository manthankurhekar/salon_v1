import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env, isTest } from './config/env';
import { logger } from './lib/logger';
import { openApiRegistry } from './lib/http';
import { getRedis } from './lib/redis';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { keepWebhookRawBody } from './modules/notifications/webhooks.routes';
import { apiRouters } from './routes';

let cachedDoc: unknown = null;
function openApiDoc(): unknown {
  if (!cachedDoc) {
    cachedDoc = new OpenApiGeneratorV31(openApiRegistry.definitions).generateDocument({
      openapi: '3.1.0',
      info: {
        title: 'SalonOS API',
        version: '0.1.0',
        description:
          'Times are UTC ISO strings; dates are salon-local YYYY-MM-DD; money is integer paise. Errors: { error: { code, message, details? } }. Response shapes are the DTOs in packages/shared/src/types.',
      },
      servers: [{ url: '/' }],
    });
  }
  return cachedDoc;
}

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  // Only trust X-Forwarded-For from our own proxy, or anyone could fake their IP and skip rate limits.
  app.set('trust proxy', /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY);
  app.use(helmet({ contentSecurityPolicy: false }));
  const origins = env.WEB_ORIGIN.split(',').map((s) => s.trim());
  app.use(cors({ origin: origins, credentials: true }));
  app.use(express.json({ limit: '100kb', verify: keepWebhookRawBody }));
  app.use(cookieParser());
  if (!isTest) {
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (req) => req.url === '/api/v1/health' },
        // the query string can hold personal data (phone search, location), so it is never logged
        serializers: { req: (req: { id?: unknown; method?: string; url?: string }) => ({ id: req.id, method: req.method, url: String(req.url ?? '').split('?')[0] }) },
      }),
    );
  }

  app.get('/api/v1/health', async (_req, res) => {
    const db = mongoose.connection.readyState === 1;
    let redis: boolean | 'skipped' = 'skipped';
    if (env.QUEUE_DRIVER === 'bullmq' && !isTest) {
      redis = await getRedis()
        .ping()
        .then((r) => r === 'PONG')
        .catch(() => false);
    }
    const ok = db && redis !== false;
    res.status(ok ? 200 : 503).json({ ok, db, redis, time: new Date().toISOString() });
  });

  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiDoc());
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(undefined, { swaggerOptions: { url: '/api/openapi.json' } }));

  for (const r of apiRouters) app.use('/api/v1', r.router);

  app.use('/api', notFoundHandler);
  if (env.WEB_DIST_DIR) serveWebApp(app, path.resolve(process.cwd(), env.WEB_DIST_DIR));
  app.use(errorHandler);
  return app;
}

/**
 * Serves the built web app from the same address as the API. Hashed files (assets/) are cached for a year;
 * index.html and the service worker are never cached, so a new deploy is picked up on the next visit.
 * Any other path gets index.html, so links like /salons/luxe-co-studio work when opened directly.
 */
function serveWebApp(app: Express, dir: string): void {
  const index = path.join(dir, 'index.html');
  if (!existsSync(index)) {
    logger.warn({ dir }, 'WEB_DIST_DIR has no index.html; the web app is not served');
    return;
  }
  const noCache = 'no-cache';
  app.use(
    express.static(dir, {
      index: false,
      setHeaders(res, file) {
        const rel = path.relative(dir, file);
        if (rel.startsWith(`assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else res.setHeader('Cache-Control', noCache);
      },
    }),
  );
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.setHeader('Cache-Control', noCache);
    res.sendFile(index);
  });
}
