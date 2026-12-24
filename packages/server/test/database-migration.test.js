import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { StatusDatabase } from '../src/db/database.js';

describe('StatusDatabase (node:sqlite)', () => {
  it('detects host environment migration (AWS EC2 -> Local Linux)', () => {
    const db = new StatusDatabase(':memory:');
    try {
      const first = db.recordHostBoot({
        fingerprint: 'ec2-fingerprint-001',
        provider: 'aws-ec2',
        environmentLabel: 'AWS EC2 · ap-southeast-1',
        osLabel: 'Ubuntu 24.04 · Kernel 6.8',
      });
      assert.equal(first.migrated, false);
      assert.equal(first.eventType, 'boot');

      const second = db.recordHostBoot({
        fingerprint: 'local-fingerprint-002',
        provider: 'local-linux',
        environmentLabel: 'Local Linux Server',
        osLabel: 'Debian 12 · Kernel 6.1',
      });
      assert.equal(second.migrated, true);
      assert.equal(second.eventType, 'migrated');
      assert.match(second.summary, /AWS EC2/);
      assert.match(second.summary, /Local Linux Server/);

      const events = db.getHostEvents(5);
      assert.equal(events.length, 2);
      assert.equal(events[0].eventType, 'migrated');
    } finally {
      db.close();
    }
  });

  it('tracks service check buckets and incident open/resolve lifecycle', () => {
    const db = new StatusDatabase(':memory:');
    try {
      const now = Date.now();
      db.insertServiceChecks([
        {
          id: 'api-svc',
          projectId: 'core',
          name: 'Core API',
          sourceType: 'http',
          status: 'operational',
          latencyMs: 32,
          summary: 'HTTP 200 · 32ms',
          checkedAt: now - 60_000,
        },
        {
          id: 'api-svc',
          projectId: 'core',
          name: 'Core API',
          sourceType: 'http',
          status: 'down',
          latencyMs: 3000,
          summary: 'Connection timed out',
          checkedAt: now - 30_000,
        },
      ]);

      const history = db.getServiceHistory('api-svc', 24 * 60 * 60 * 1000, 24);
      assert.equal(history.totalChecks, 2);
      assert.equal(history.uptimePercent, 50);
      assert.equal(history.buckets.length, 24);

      const opened = db.recordServiceTransition(
        {
          id: 'api-svc',
          projectId: 'core',
          name: 'Core API',
          status: 'down',
          summary: 'Connection timed out',
        },
        now - 30_000,
      );
      assert.equal(opened.transition, 'opened');
      assert.equal(opened.incident.status, 'open');

      const resolved = db.recordServiceTransition(
        {
          id: 'api-svc',
          projectId: 'core',
          name: 'Core API',
          status: 'operational',
          summary: 'HTTP 200 · 28ms',
        },
        now,
      );
      assert.equal(resolved.transition, 'resolved');
      assert.equal(resolved.incident.status, 'resolved');
      assert.equal(resolved.incident.durationMs, 30_000);
    } finally {
      db.close();
    }
  });
});
