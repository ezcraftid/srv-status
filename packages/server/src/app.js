import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { StatusDatabase } from './db/database.js';
import { AlertService } from './services/alertService.js';
import { MonitorEngine } from './services/monitorEngine.js';
import { StreamHub } from './services/streamHub.js';
import { registerApiRoutes } from './routes/api.js';

export async function createServer(options = {}) {
  const {
    config,
    dbPath,
    enableBackgroundLoop = true,
    deferInitialProbes = false,
    logger = true,
  } = options;

  const fastify = Fastify({
    logger: logger
      ? {
          level: config.env.NODE_ENV === 'production' ? 'info' : 'warn',
        }
      : false,
    trustProxy: true,
  });

  await fastify.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  });

  await fastify.register(rateLimit, {
    max: config.env.RATE_LIMIT_MAX,
    timeWindow: config.env.RATE_LIMIT_WINDOW_MS,
    allowList: (req) => req.url === '/api/health',
  });

  const resolvedDbPath = dbPath || path.join(config.dataDir, 'status.db');
  const db = new StatusDatabase(resolvedDbPath);
  const streamHub = new StreamHub(config.env.MAX_SSE_CLIENTS);
  const alertService = new AlertService(config.env, fastify.log);
  const engine = new MonitorEngine({
    config,
    db,
    streamHub,
    alertService,
    logger: fastify.log,
  });

  await engine.initialize({ runInitialProbes: !deferInitialProbes });
  if (enableBackgroundLoop && !deferInitialProbes) {
    engine.start();
  }

  await registerApiRoutes(fastify, { engine, streamHub });

  const webDistDir = path.resolve(config.rootDir, 'packages/web/dist');
  if (fs.existsSync(webDistDir)) {
    await fastify.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      wildcard: false,
    });

    fastify.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.code(404).send({
          error: 'NOT_FOUND',
          message: 'API endpoint not found.',
        });
      }
      return reply.sendFile('index.html');
    });
  } else {
    fastify.setNotFoundHandler((request, reply) => {
      return reply.code(404).send({
        error: 'NOT_FOUND',
        message: request.url.startsWith('/api/')
          ? 'API endpoint not found.'
          : 'Web bundle not built yet. Run "npm run build" first.',
      });
    });
  }

  fastify.setErrorHandler((err, _request, reply) => {
    const statusCode = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (statusCode >= 500) {
      fastify.log.error({ err: err.message }, 'Unhandled server error');
    }
    reply.code(statusCode).send({
      error: statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : err.code || 'REQUEST_ERROR',
      message:
        statusCode >= 500 && config.env.NODE_ENV === 'production'
          ? 'An unexpected error occurred.'
          : err.message,
    });
  });

  fastify.addHook('preClose', async () => {
    streamHub.closeAll();
  });

  fastify.addHook('onClose', async () => {
    engine.stop();
    db.close();
  });

  fastify.decorate('monitorEngine', engine);
  fastify.decorate('statusDb', db);
  fastify.decorate('streamHub', streamHub);

  return fastify;
}
