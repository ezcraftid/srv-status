import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import { performance } from 'node:perf_hooks';

function classifyError(err) {
  if (!err) return 'Probe failed';
  const code = err.code || err.cause?.code || '';
  if (err.name === 'AbortError' || code === 'ETIMEDOUT') return 'Connection timed out';
  if (code === 'ECONNREFUSED') return 'Connection refused';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'Host DNS lookup failed';
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return 'Network unreachable';
  if (code === 'ECONNRESET') return 'Connection reset by peer';
  if (String(code).includes('CERT') || String(code).includes('TLS')) return 'TLS certificate error';
  return 'Service unreachable';
}

function checkTlsCertificate(hostname, port = 443, timeoutMs = 3000) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const socket = tls.connect({
      host: hostname,
      port,
      servername: hostname,
      rejectUnauthorized: true,
      timeout: timeoutMs,
    });

    socket.on('secureConnect', () => {
      try {
        const cert = socket.getPeerCertificate();
        if (cert && cert.valid_to) {
          const expiresAt = Date.parse(cert.valid_to);
          if (Number.isFinite(expiresAt)) {
            const daysRemaining = Math.floor((expiresAt - Date.now()) / (24 * 60 * 60 * 1000));
            finish({
              valid: true,
              daysRemaining,
              expiresAt,
            });
            socket.end();
            return;
          }
        }
        finish(null);
      } catch {
        finish(null);
      } finally {
        socket.end();
      }
    });

    socket.on('timeout', () => {
      socket.destroy();
      finish(null);
    });

    socket.on('error', (err) => {
      const code = String(err?.code || '');
      socket.destroy();
      if (code.includes('CERT_HAS_EXPIRED')) {
        finish({ valid: false, daysRemaining: 0, expiresAt: null });
        return;
      }
      finish(null);
    });
  });
}

async function runHttpProbe(monitor, thresholds) {
  const checkedAt = Date.now();
  const start = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), monitor.timeoutMs);

  try {
    const res = await fetch(monitor.target, {
      method: monitor.method || 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'LocalSrv-Status-Probe/1.0',
      },
    });

    let keywordOk = true;
    if (monitor.keyword && monitor.method !== 'HEAD') {
      const body = await res.text();
      keywordOk = body.includes(monitor.keyword);
    } else {
      // Drain body cleanly to avoid leaking connections
      await res.arrayBuffer().catch(() => {});
    }

    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const statusMatch = monitor.expectedStatus.includes(res.status);

    let sslInfo = null;
    try {
      const parsed = new URL(monitor.target);
      if (parsed.protocol === 'https:') {
        sslInfo = await checkTlsCertificate(
          parsed.hostname,
          Number(parsed.port) || 443,
          Math.min(3000, monitor.timeoutMs),
        );
      }
    } catch {
      // Ignore SSL lookup errors
    }

    let status = 'operational';
    let summary = `HTTP ${res.status} · ${latencyMs}ms`;

    if (!statusMatch) {
      status = 'down';
      summary = `Unexpected HTTP ${res.status}`;
    } else if (!keywordOk) {
      status = 'degraded';
      summary = `HTTP ${res.status} · Response validation mismatch`;
    } else if (sslInfo && sslInfo.daysRemaining <= 0) {
      status = 'down';
      summary = 'TLS certificate expired';
    } else if (sslInfo && sslInfo.daysRemaining <= thresholds.sslWarnDays) {
      status = 'degraded';
      summary = `HTTP ${res.status} · TLS expires in ${sslInfo.daysRemaining}d`;
    } else if (latencyMs >= monitor.degradedLatencyMs) {
      status = 'degraded';
      summary = `HTTP ${res.status} · High latency (${latencyMs}ms)`;
    }

    return {
      id: monitor.id,
      name: monitor.name,
      sourceType: 'http',
      status,
      latencyMs,
      summary,
      checkedAt,
      rawTarget: monitor.target,
      publicTarget: monitor.publicTarget || null,
      meta: {
        httpStatus: res.status,
        sslDaysRemaining: sslInfo ? sslInfo.daysRemaining : null,
      },
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    return {
      id: monitor.id,
      name: monitor.name,
      sourceType: 'http',
      status: 'down',
      latencyMs,
      summary: classifyError(err),
      checkedAt,
      rawTarget: monitor.target,
      publicTarget: monitor.publicTarget || null,
      meta: {},
    };
  } finally {
    clearTimeout(timer);
  }
}

function runTcpProbe(monitor) {
  return new Promise((resolve) => {
    const checkedAt = Date.now();
    const start = performance.now();
    let settled = false;

    const socket = net.createConnection({
      host: monitor.host,
      port: monitor.port,
    });
    socket.setTimeout(monitor.timeoutMs);

    const finish = (status, summary) => {
      if (settled) return;
      settled = true;
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      socket.destroy();
      resolve({
        id: monitor.id,
        name: monitor.name,
        sourceType: 'tcp',
        status,
        latencyMs,
        summary,
        checkedAt,
        rawTarget: `${monitor.host}:${monitor.port}`,
        publicTarget: monitor.publicTarget || null,
        meta: {},
      });
    };

    socket.on('connect', () => {
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      if (latencyMs >= monitor.degradedLatencyMs) {
        finish('degraded', `TCP connected · Slow handshake (${latencyMs}ms)`);
      } else {
        finish('operational', `TCP connected · ${latencyMs}ms`);
      }
    });

    socket.on('timeout', () => {
      finish('down', 'TCP connection timed out');
    });

    socket.on('error', (err) => {
      finish('down', classifyError(err));
    });
  });
}

async function runDnsProbe(monitor) {
  const checkedAt = Date.now();
  const start = performance.now();

  let timer;
  try {
    const records = await Promise.race([
      dns.resolve(monitor.hostname, monitor.recordType),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('DNS lookup timed out');
          err.code = 'ETIMEDOUT';
          reject(err);
        }, monitor.timeoutMs);
      }),
    ]);

    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const count = Array.isArray(records) ? records.length : 1;
    const status = latencyMs >= monitor.degradedLatencyMs ? 'degraded' : 'operational';
    const summary =
      status === 'degraded'
        ? `DNS ${monitor.recordType} (${count} rec) · Slow (${latencyMs}ms)`
        : `DNS ${monitor.recordType} resolved (${count} rec) · ${latencyMs}ms`;

    return {
      id: monitor.id,
      name: monitor.name,
      sourceType: 'dns',
      status,
      latencyMs,
      summary,
      checkedAt,
      rawTarget: monitor.hostname,
      publicTarget: monitor.publicTarget || monitor.hostname,
      meta: {
        recordType: monitor.recordType,
        recordCount: count,
      },
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    return {
      id: monitor.id,
      name: monitor.name,
      sourceType: 'dns',
      status: 'down',
      latencyMs,
      summary: classifyError(err),
      checkedAt,
      rawTarget: monitor.hostname,
      publicTarget: monitor.publicTarget || monitor.hostname,
      meta: {
        recordType: monitor.recordType,
      },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

export async function collectProjectProbes(projects, thresholds) {
  const flatTasks = [];
  for (const project of projects) {
    for (const monitor of project.monitors) {
      flatTasks.push({ project, monitor });
    }
  }

  const results = await runWithConcurrency(flatTasks, 6, async ({ project, monitor }) => {
    let result;
    if (monitor.type === 'http') {
      result = await runHttpProbe(monitor, thresholds);
    } else if (monitor.type === 'tcp') {
      result = await runTcpProbe(monitor);
    } else {
      result = await runDnsProbe(monitor);
    }
    return {
      ...result,
      projectId: project.id,
      projectName: project.name,
      projectDescription: project.description || '',
    };
  });

  return results;
}
