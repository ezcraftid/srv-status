import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadAppConfig } from '../src/config/index.js';
import { createServer } from '../src/app.js';

describe('Fastify Public Status API (Integration)', () => {
  let server;

  before(async () => {
    const config = loadAppConfig({
      skipDotEnv: true,
      envOverrides: {
        NODE_ENV: 'test',
        PORT: '3999',
        ENABLE_CLOUD_IMDS: 'false',
      },
    });
    // Use empty external probe targets during isolated test run
    config.monitors.projects = [];
    config.monitors.discovery.systemd.enabled = false;
    config.monitors.discovery.docker.enabled = false;
    config.monitors.discovery.pm2.enabled = false;

    server = await createServer({
      config,
      dbPath: ':memory:',
      enableBackgroundLoop: false,
      logger: false,
    });
  });

  after(async () => {
    if (server) {
      await server.close();
    }
  });

  it('GET /api/health returns ok with security headers', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/health' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.ok(res.headers['content-security-policy']);

    const body = res.json();
    assert.equal(body.status, 'ok');
    assert.equal(typeof body.uptimeSeconds, 'number');
  });

  it('GET /api/overview returns sanitized snapshot and time-series', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/overview?range=15m' });
    assert.equal(res.statusCode, 200);
    const body = res.json();

    assert.equal(body.host.hostname, null);
    assert.ok(body.host.environmentLabel);
    assert.ok(body.telemetry);
    assert.equal(body.series.range, '15m');
    assert.ok(Array.isArray(body.series.points));
    assert.ok(body.series.points.length >= 1);
  });

  it('GET /api/overview rejects invalid range with 400', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/overview?range=999y' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'INVALID_QUERY');
  });

  it('GET /api/services/:id validates format and returns 404 for unknown id', async () => {
    const bad = await server.inject({ method: 'GET', url: '/api/services/bad$id!' });
    assert.equal(bad.statusCode, 400);

    const missing = await server.inject({ method: 'GET', url: '/api/services/unknown-service' });
    assert.equal(missing.statusCode, 404);
  });

  it('enforces read-only public surface (rejects POST mutations)', async () => {
    const res = await server.inject({
      method: 'POST',
      url: '/api/overview',
      payload: { hack: true },
    });
    assert.equal(res.statusCode, 404);
  });
});
