import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export class StatusDatabase {
  constructor(dbPath) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.#initSchema();
  }

  #initSchema() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS host_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        fingerprint TEXT NOT NULL,
        provider TEXT NOT NULL,
        environment_label TEXT NOT NULL,
        os_label TEXT NOT NULL,
        event_type TEXT NOT NULL,
        summary TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_host_events_ts ON host_events(ts DESC);

      CREATE TABLE IF NOT EXISTS telemetry_samples (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        cpu_percent REAL NOT NULL,
        load1 REAL NOT NULL,
        load5 REAL NOT NULL,
        load15 REAL NOT NULL,
        mem_percent REAL NOT NULL,
        mem_used_bytes INTEGER NOT NULL,
        mem_total_bytes INTEGER NOT NULL,
        swap_percent REAL NOT NULL,
        disk_max_percent REAL NOT NULL,
        net_rx_bps REAL NOT NULL,
        net_tx_bps REAL NOT NULL,
        temp_c REAL
      );

      CREATE INDEX IF NOT EXISTS idx_telemetry_ts ON telemetry_samples(ts);

      CREATE TABLE IF NOT EXISTS service_checks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        service_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        source_type TEXT NOT NULL,
        status TEXT NOT NULL,
        latency_ms REAL,
        summary TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_service_checks_svc_ts ON service_checks(service_id, ts);
      CREATE INDEX IF NOT EXISTS idx_service_checks_ts ON service_checks(ts);

      CREATE TABLE IF NOT EXISTS incidents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        service_id TEXT NOT NULL,
        service_name TEXT NOT NULL,
        project_id TEXT NOT NULL,
        severity TEXT NOT NULL,
        status TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        resolved_at INTEGER,
        duration_ms INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_incidents_status_started ON incidents(status, started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_incidents_started ON incidents(started_at DESC);
    `);

    this.stmts = {
      getLatestHostEvent: this.db.prepare(
        'SELECT * FROM host_events ORDER BY ts DESC, id DESC LIMIT 1',
      ),
      insertHostEvent: this.db.prepare(
        `INSERT INTO host_events (ts, fingerprint, provider, environment_label, os_label, event_type, summary)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ),
      getHostEvents: this.db.prepare(
        'SELECT id, ts, provider, environment_label, os_label, event_type, summary FROM host_events ORDER BY ts DESC, id DESC LIMIT ?',
      ),
      insertTelemetry: this.db.prepare(
        `INSERT INTO telemetry_samples
          (ts, cpu_percent, load1, load5, load15, mem_percent, mem_used_bytes, mem_total_bytes, swap_percent, disk_max_percent, net_rx_bps, net_tx_bps, temp_c)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      getTelemetrySince: this.db.prepare(
        `SELECT ts, cpu_percent, load1, load5, load15, mem_percent, mem_used_bytes, mem_total_bytes, swap_percent, disk_max_percent, net_rx_bps, net_tx_bps, temp_c
         FROM telemetry_samples
         WHERE ts >= ?
         ORDER BY ts ASC`,
      ),
      insertServiceCheck: this.db.prepare(
        `INSERT INTO service_checks (ts, service_id, project_id, name, source_type, status, latency_ms, summary)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      getServiceChecksSince: this.db.prepare(
        `SELECT ts, service_id, status, latency_ms, summary
         FROM service_checks
         WHERE service_id = ? AND ts >= ?
         ORDER BY ts ASC`,
      ),
      getOpenIncidentByService: this.db.prepare(
        `SELECT * FROM incidents WHERE service_id = ? AND status = 'open' ORDER BY started_at DESC LIMIT 1`,
      ),
      insertIncident: this.db.prepare(
        `INSERT INTO incidents (service_id, service_name, project_id, severity, status, title, summary, started_at, resolved_at, duration_ms)
         VALUES (?, ?, ?, ?, 'open', ?, ?, ?, NULL, NULL)`,
      ),
      updateIncidentSummary: this.db.prepare(
        `UPDATE incidents SET severity = ?, title = ?, summary = ? WHERE id = ?`,
      ),
      resolveIncident: this.db.prepare(
        `UPDATE incidents SET status = 'resolved', resolved_at = ?, duration_ms = ? WHERE id = ?`,
      ),
      getRecentIncidents: this.db.prepare(
        `SELECT id, service_id, service_name, project_id, severity, status, title, summary, started_at, resolved_at, duration_ms
         FROM incidents
         ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END, started_at DESC
         LIMIT ?`,
      ),
      pruneTelemetry: this.db.prepare('DELETE FROM telemetry_samples WHERE ts < ?'),
      pruneChecks: this.db.prepare('DELETE FROM service_checks WHERE ts < ?'),
      pruneResolvedIncidents: this.db.prepare(
        "DELETE FROM incidents WHERE status = 'resolved' AND started_at < ?",
      ),
    };
  }

  recordHostBoot(envInfo) {
    const now = Date.now();
    const latest = this.stmts.getLatestHostEvent.get();
    if (!latest) {
      const summary = `Initialized monitoring on ${envInfo.environmentLabel} (${envInfo.osLabel})`;
      this.stmts.insertHostEvent.run(
        now,
        envInfo.fingerprint,
        envInfo.provider,
        envInfo.environmentLabel,
        envInfo.osLabel,
        'boot',
        summary,
      );
      return { migrated: false, eventType: 'boot', summary };
    }

    if (latest.fingerprint !== envInfo.fingerprint || latest.provider !== envInfo.provider) {
      const summary = `Host environment adapted from ${latest.environment_label} to ${envInfo.environmentLabel} (${envInfo.osLabel})`;
      this.stmts.insertHostEvent.run(
        now,
        envInfo.fingerprint,
        envInfo.provider,
        envInfo.environmentLabel,
        envInfo.osLabel,
        'migrated',
        summary,
      );
      return { migrated: true, eventType: 'migrated', summary };
    }

    return { migrated: false, eventType: 'unchanged', summary: latest.summary };
  }

  getHostEvents(limit = 10) {
    return this.stmts.getHostEvents.all(limit).map((row) => ({
      id: row.id,
      ts: row.ts,
      provider: row.provider,
      environmentLabel: row.environment_label,
      osLabel: row.os_label,
      eventType: row.event_type,
      summary: row.summary,
    }));
  }

  insertTelemetry(sample) {
    this.stmts.insertTelemetry.run(
      sample.ts,
      sample.cpuPercent,
      sample.loadAvg[0],
      sample.loadAvg[1],
      sample.loadAvg[2],
      sample.memoryPercent,
      sample.memoryUsedBytes,
      sample.memoryTotalBytes,
      sample.swapPercent,
      sample.diskMaxPercent,
      sample.networkRxBps,
      sample.networkTxBps,
      sample.temperatureC ?? null,
    );
  }

  getTelemetrySeries(rangeMs, maxPoints = 120) {
    const since = Date.now() - rangeMs;
    const rows = this.stmts.getTelemetrySince.all(since);
    const mapped = rows.map((r) => ({
      ts: r.ts,
      cpuPercent: Number(r.cpu_percent.toFixed(1)),
      load1: Number(r.load1.toFixed(2)),
      load5: Number(r.load5.toFixed(2)),
      load15: Number(r.load15.toFixed(2)),
      memoryPercent: Number(r.mem_percent.toFixed(1)),
      memoryUsedBytes: r.mem_used_bytes,
      memoryTotalBytes: r.mem_total_bytes,
      swapPercent: Number(r.swap_percent.toFixed(1)),
      diskMaxPercent: Number(r.disk_max_percent.toFixed(1)),
      networkRxBps: Math.round(r.net_rx_bps),
      networkTxBps: Math.round(r.net_tx_bps),
      temperatureC: r.temp_c !== null ? Number(r.temp_c.toFixed(1)) : null,
    }));

    if (mapped.length <= maxPoints) {
      return mapped;
    }

    // Downsample evenly into maxPoints buckets preserving peaks & averages cleanly
    const bucketSize = mapped.length / maxPoints;
    const result = [];
    for (let i = 0; i < maxPoints; i += 1) {
      const start = Math.floor(i * bucketSize);
      const end = Math.min(mapped.length, Math.floor((i + 1) * bucketSize));
      const slice = mapped.slice(start, Math.max(start + 1, end));
      const avg = (fn) => slice.reduce((acc, item) => acc + fn(item), 0) / slice.length;
      const last = slice[slice.length - 1];
      result.push({
        ts: last.ts,
        cpuPercent: Number(avg((x) => x.cpuPercent).toFixed(1)),
        load1: Number(avg((x) => x.load1).toFixed(2)),
        load5: Number(avg((x) => x.load5).toFixed(2)),
        load15: Number(avg((x) => x.load15).toFixed(2)),
        memoryPercent: Number(avg((x) => x.memoryPercent).toFixed(1)),
        memoryUsedBytes: last.memoryUsedBytes,
        memoryTotalBytes: last.memoryTotalBytes,
        swapPercent: Number(avg((x) => x.swapPercent).toFixed(1)),
        diskMaxPercent: Number(avg((x) => x.diskMaxPercent).toFixed(1)),
        networkRxBps: Math.round(avg((x) => x.networkRxBps)),
        networkTxBps: Math.round(avg((x) => x.networkTxBps)),
        temperatureC: last.temperatureC,
      });
    }
    return result;
  }

  insertServiceChecks(checks) {
    if (!checks.length) return;
    this.db.exec('BEGIN');
    try {
      for (const check of checks) {
        this.stmts.insertServiceCheck.run(
          check.checkedAt,
          check.id,
          check.projectId,
          check.name,
          check.sourceType,
          check.status,
          check.latencyMs ?? null,
          check.summary,
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getServiceHistory(serviceId, windowMs = 24 * 60 * 60 * 1000, bucketCount = 36) {
    const now = Date.now();
    const start = now - windowMs;
    const rows = this.stmts.getServiceChecksSince.all(serviceId, start);

    const bucketDuration = windowMs / bucketCount;
    const buckets = Array.from({ length: bucketCount }, (_, idx) => ({
      startTs: Math.round(start + idx * bucketDuration),
      endTs: Math.round(start + (idx + 1) * bucketDuration),
      status: 'no_data',
      checks: 0,
      upCount: 0,
      degradedCount: 0,
      downCount: 0,
      avgLatencyMs: null,
      latencySum: 0,
      latencySamples: 0,
    }));

    let totalChecks = 0;
    let totalHealthy = 0;

    for (const row of rows) {
      const idx = Math.min(
        bucketCount - 1,
        Math.max(0, Math.floor((row.ts - start) / bucketDuration)),
      );
      const bucket = buckets[idx];
      bucket.checks += 1;
      totalChecks += 1;

      if (row.status === 'operational') {
        bucket.upCount += 1;
        totalHealthy += 1;
      } else if (row.status === 'degraded') {
        bucket.degradedCount += 1;
        totalHealthy += 0.5;
      } else if (row.status === 'down') {
        bucket.downCount += 1;
      }

      if (typeof row.latency_ms === 'number' && Number.isFinite(row.latency_ms)) {
        bucket.latencySum += row.latency_ms;
        bucket.latencySamples += 1;
      }
    }

    const formattedBuckets = buckets.map((b) => {
      let status = 'no_data';
      if (b.checks > 0) {
        if (b.downCount > 0) status = 'down';
        else if (b.degradedCount > 0) status = 'degraded';
        else status = 'operational';
      }
      return {
        startTs: b.startTs,
        endTs: b.endTs,
        status,
        checks: b.checks,
        avgLatencyMs:
          b.latencySamples > 0 ? Math.round(b.latencySum / b.latencySamples) : null,
      };
    });

    const uptimePercent =
      totalChecks > 0 ? Number(((totalHealthy / totalChecks) * 100).toFixed(2)) : null;

    const recentSamples = rows.slice(-40).map((r) => ({
      ts: r.ts,
      status: r.status,
      latencyMs: r.latency_ms !== null ? Math.round(r.latency_ms) : null,
      summary: r.summary,
    }));

    return {
      uptimePercent,
      totalChecks,
      buckets: formattedBuckets,
      recentSamples,
    };
  }

  recordServiceTransition(service, now = Date.now()) {
    const open = this.stmts.getOpenIncidentByService.get(service.id);

    if (service.status === 'down' || service.status === 'degraded') {
      const severity = service.status === 'down' ? 'critical' : 'warning';
      const title =
        service.status === 'down'
          ? `${service.name} is unreachable`
          : `${service.name} is experiencing degraded performance`;

      if (!open) {
        const res = this.stmts.insertIncident.run(
          service.id,
          service.name,
          service.projectId,
          severity,
          title,
          service.summary,
          now,
        );
        return {
          transition: 'opened',
          incident: {
            id: Number(res.lastInsertRowid),
            serviceId: service.id,
            serviceName: service.name,
            projectId: service.projectId,
            severity,
            status: 'open',
            title,
            summary: service.summary,
            startedAt: now,
            resolvedAt: null,
            durationMs: null,
          },
        };
      }

      if (open.severity !== severity || open.summary !== service.summary) {
        this.stmts.updateIncidentSummary.run(severity, title, service.summary, open.id);
        return {
          transition: open.severity !== severity ? 'escalated' : 'updated',
          incident: {
            id: open.id,
            serviceId: open.service_id,
            serviceName: open.service_name,
            projectId: open.project_id,
            severity,
            status: 'open',
            title,
            summary: service.summary,
            startedAt: open.started_at,
            resolvedAt: null,
            durationMs: null,
          },
        };
      }
      return { transition: 'unchanged', incident: null };
    }

    if (service.status === 'operational' && open) {
      const durationMs = Math.max(0, now - open.started_at);
      this.stmts.resolveIncident.run(now, durationMs, open.id);
      return {
        transition: 'resolved',
        incident: {
          id: open.id,
          serviceId: open.service_id,
          serviceName: open.service_name,
          projectId: open.project_id,
          severity: open.severity,
          status: 'resolved',
          title: open.title,
          summary: `Recovered (${service.summary})`,
          startedAt: open.started_at,
          resolvedAt: now,
          durationMs,
        },
      };
    }

    return { transition: 'unchanged', incident: null };
  }

  getRecentIncidents(limit = 25) {
    return this.stmts.getRecentIncidents.all(limit).map((r) => ({
      id: r.id,
      serviceId: r.service_id,
      serviceName: r.service_name,
      projectId: r.project_id,
      severity: r.severity,
      status: r.status,
      title: r.title,
      summary: r.summary,
      startedAt: r.started_at,
      resolvedAt: r.resolved_at,
      durationMs: r.duration_ms,
    }));
  }

  pruneOldRecords(retentionHours) {
    const cutoff = Date.now() - retentionHours * 60 * 60 * 1000;
    this.stmts.pruneTelemetry.run(cutoff);
    this.stmts.pruneChecks.run(cutoff);
    this.stmts.pruneResolvedIncidents.run(cutoff);
  }

  close() {
    this.db.close();
  }
}
