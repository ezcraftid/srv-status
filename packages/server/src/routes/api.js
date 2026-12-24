import { z } from 'zod';
import { RANGE_WINDOWS } from '../services/monitorEngine.js';

const rangeQuerySchema = z.object({
  range: z.enum(['15m', '1h', '6h', '24h']).default('15m'),
});

const serviceIdParamsSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-zA-Z0-9:._-]+$/),
});

export async function registerApiRoutes(fastify, { engine, streamHub }) {
  fastify.get('/api/health', async () => {
    const snap = engine.getSnapshot();
    return {
      status: 'ok',
      overallStatus: snap?.overall?.status || 'initializing',
      uptimeSeconds: Math.floor(process.uptime()),
      updatedAt: snap?.updatedAt || Date.now(),
    };
  });

  fastify.get('/api/overview', async (request, reply) => {
    const parsed = rangeQuerySchema.safeParse(request.query || {});
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'INVALID_QUERY',
        message: `Unsupported range parameter. Use one of: ${Object.keys(RANGE_WINDOWS).join(', ')}`,
      });
    }

    const snapshot = engine.getSnapshot();
    if (!snapshot) {
      return reply.code(503).send({
        error: 'INITIALIZING',
        message: 'Telemetry collector is warming up. Retry in a moment.',
      });
    }

    const series = engine.getTelemetryRange(parsed.data.range);
    return {
      ...snapshot,
      series,
    };
  });

  fastify.get('/api/telemetry', async (request, reply) => {
    const parsed = rangeQuerySchema.safeParse(request.query || {});
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'INVALID_QUERY',
        message: `Unsupported range parameter. Use one of: ${Object.keys(RANGE_WINDOWS).join(', ')}`,
      });
    }

    return engine.getTelemetryRange(parsed.data.range);
  });

  fastify.get('/api/services/:id', async (request, reply) => {
    const parsed = serviceIdParamsSchema.safeParse(request.params || {});
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'INVALID_SERVICE_ID',
        message: 'Invalid service identifier format.',
      });
    }

    const detail = engine.getServiceDetail(parsed.data.id);
    if (!detail) {
      return reply.code(404).send({
        error: 'NOT_FOUND',
        message: 'Service not found.',
      });
    }
    return detail;
  });

  fastify.get('/api/incidents', async () => {
    const snap = engine.getSnapshot();
    return {
      incidents: snap?.incidents || [],
      hostEvents: snap?.hostEvents || [],
      updatedAt: snap?.updatedAt || Date.now(),
    };
  });

  fastify.get('/api/stream', async (request, reply) => {
    const snapshot = engine.getSnapshot();
    streamHub.attach(request, reply, snapshot);
    return reply;
  });
}
