import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { interpolateEnvPlaceholders, loadAppConfig } from '../src/config/index.js';
import {
  sanitizeHostSummary,
  sanitizeTarget,
  sanitizeTelemetry,
} from '../src/services/sanitizer.js';

describe('Config & Env Interpolation', () => {
  it('interpolates ${VAR:-default} placeholders recursively', () => {
    const input = {
      target: 'http://127.0.0.1:${PORT:-3080}/api/health',
      host: '${APP_HOST:-localhost}',
      nested: ['${MISSING:-fallback}'],
    };
    const out = interpolateEnvPlaceholders(input, { PORT: '4000' });
    assert.equal(out.target, 'http://127.0.0.1:4000/api/health');
    assert.equal(out.host, 'localhost');
    assert.deepEqual(out.nested, ['fallback']);
  });

  it('fails fast on invalid PORT or ALERT_WEBHOOK_URL', () => {
    assert.throws(
      () =>
        loadAppConfig({
          skipDotEnv: true,
          envOverrides: { PORT: '999999' },
        }),
      /Invalid environment configuration/,
    );
    assert.throws(
      () =>
        loadAppConfig({
          skipDotEnv: true,
          envOverrides: { ALERT_WEBHOOK_URL: 'ftp://invalid.example.com' },
        }),
      /Invalid environment configuration/,
    );
  });
});

describe('Public-Safe Sanitizer', () => {
  const strictPrivacy = {
    exposeHostname: false,
    exposeIpAddresses: false,
    exposeMountPaths: false,
    exposeProbeTargets: false,
  };

  it('masks raw hostname and private probe endpoints by default', () => {
    const host = sanitizeHostSummary(
      {
        nodeAlias: 'Primary Compute Node',
        rawHostname: 'ip-10-0-1-42.ec2.internal',
        provider: 'aws-ec2',
        providerLabel: 'AWS EC2',
        region: 'ap-southeast-1',
        environmentLabel: 'AWS EC2 · ap-southeast-1',
        osLabel: 'Ubuntu 24.04 · Kernel 6.8',
        arch: 'x64',
        cpuModel: 'AMD EPYC',
        cpuCores: 2,
        totalMemoryBytes: 4 * 1024 ** 3,
        capabilities: { probes: true, systemd: true, docker: false, pm2: true, thermal: false },
      },
      strictPrivacy,
    );

    assert.equal(host.hostname, null);
    assert.equal(host.nodeAlias, 'Primary Compute Node');

    const localHttpTarget = sanitizeTarget(
      {
        sourceType: 'http',
        rawTarget: 'http://127.0.0.1:3080/internal/health?token=secret123',
        publicTarget: null,
      },
      strictPrivacy,
    );
    assert.equal(localHttpTarget, 'HTTP Local Endpoint');
    assert.ok(!localHttpTarget.includes('secret123'));
    assert.ok(!localHttpTarget.includes('127.0.0.1'));

    const tcpTarget = sanitizeTarget(
      {
        sourceType: 'tcp',
        rawTarget: '10.0.0.15:5432',
        publicTarget: null,
      },
      strictPrivacy,
    );
    assert.equal(tcpTarget, 'Protected Socket');
  });

  it('replaces internal mount paths with safe volume aliases', () => {
    const tel = sanitizeTelemetry(
      {
        ts: Date.now(),
        uptimeSeconds: 1200,
        cpuPercent: 25,
        coreCount: 4,
        corePercents: [25, 25, 25, 25],
        loadAvg: [0.5, 0.4, 0.3],
        memoryPercent: 40,
        memoryUsedBytes: 2 * 1024 ** 3,
        memoryTotalBytes: 8 * 1024 ** 3,
        memoryAvailableBytes: 6 * 1024 ** 3,
        memoryCachedBytes: 512 * 1024 ** 2,
        swapTotalBytes: 0,
        swapUsedBytes: 0,
        swapPercent: 0,
        diskMaxPercent: 84,
        mounts: [
          {
            mountPoint: '/',
            fsType: 'ext4',
            totalBytes: 50 * 1024 ** 3,
            usedBytes: 42 * 1024 ** 3,
            availableBytes: 8 * 1024 ** 3,
            usedPercent: 84,
          },
          {
            mountPoint: '/mnt/private-secret-dir',
            fsType: 'xfs',
            totalBytes: 100 * 1024 ** 3,
            usedBytes: 20 * 1024 ** 3,
            availableBytes: 80 * 1024 ** 3,
            usedPercent: 20,
          },
        ],
        networkRxBps: 1024,
        networkTxBps: 2048,
        activeInterfaces: 1,
        temperatureC: 48.2,
      },
      strictPrivacy,
      { diskWarnPercent: 80, diskCriticalPercent: 90 },
    );

    assert.equal(tel.mounts[0].label, 'Root Volume');
    assert.equal(tel.mounts[0].status, 'degraded');
    assert.equal(tel.mounts[1].label, 'Storage Volume 2');
    assert.ok(!tel.mounts[1].label.includes('private-secret-dir'));
  });
});
