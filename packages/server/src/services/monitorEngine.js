import { detectHostEnvironment } from '../collectors/envDetector.js';
import { SystemTelemetryCollector } from '../collectors/systemCollector.js';
import { collectProjectProbes } from '../collectors/probeCollector.js';
import {
  collectDockerServices,
  collectPm2Services,
  collectSystemdServices,
} from '../collectors/runtimeCollectors.js';
import {
  sanitizeHostSummary,
  sanitizeService,
  sanitizeTelemetry,
} from './sanitizer.js';

export const RANGE_WINDOWS = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
};

function computeOverallHealth(services, telemetry, thresholds) {
  const counts = {
    total: services.length,
    operational: 0,
    degraded: 0,
    down: 0,
  };

  for (const svc of services) {
    if (svc.status === 'operational') counts.operational += 1;
    else if (svc.status === 'degraded') counts.degraded += 1;
    else counts.down += 1;
  }

  const hostCritical =
    telemetry &&
    (telemetry.cpuPercent >= thresholds.cpuCriticalPercent ||
      telemetry.memoryPercent >= thresholds.memoryCriticalPercent ||
      telemetry.diskMaxPercent >= thresholds.diskCriticalPercent);

  const hostWarning =
    telemetry &&
    (telemetry.cpuPercent >= thresholds.cpuWarnPercent ||
      telemetry.memoryPercent >= thresholds.memoryWarnPercent ||
      telemetry.diskMaxPercent >= thresholds.diskWarnPercent);

  if (counts.down > 0 && counts.down >= Math.ceil(Math.max(1, counts.total) / 2)) {
    return {
      status: 'major_outage',
      headline: 'Major Service Disruption Detected',
      subline: `${counts.down} of ${counts.total} monitored services are unreachable`,
      counts,
    };
  }

  if (counts.down > 0) {
    return {
      status: 'degraded',
      headline: 'Partial Service Disruption',
      subline: `${counts.down} service${counts.down > 1 ? 's' : ''} down · ${counts.operational} operational`,
      counts,
    };
  }

  if (counts.degraded > 0 || hostCritical) {
    return {
      status: 'degraded',
      headline: hostCritical
        ? 'Elevated Host Resource Pressure'
        : 'Degraded Performance Detected',
      subline: hostCritical
        ? 'Host compute or storage utilization exceeded critical threshold'
        : `${counts.degraded} service${counts.degraded > 1 ? 's' : ''} reporting elevated latency or warnings`,
      counts,
    };
  }

  if (hostWarning) {
    return {
      status: 'degraded',
      headline: 'All Services Online · Host Load Elevated',
      subline: `${counts.operational}/${counts.total} services operational · host resource warning active`,
      counts,
    };
  }

  return {
    status: 'operational',
    headline: 'All Systems Operational',
    subline:
      counts.total > 0
        ? `${counts.operational} of ${counts.total} services healthy across active runtimes`
        : 'Host telemetry active · awaiting service monitors',
    counts,
  };
}

function groupServicesByProject(services, configuredProjects) {
  const projectMap = new Map();

  for (const proj of configuredProjects) {
    projectMap.set(proj.id, {
      id: proj.id,
      name: proj.name,
      description: proj.description || '',
      services: [],
    });
  }

  for (const svc of services) {
    if (!projectMap.has(svc.projectId)) {
      projectMap.set(svc.projectId, {
        id: svc.projectId,
        name: svc.projectName,
        description: svc.projectDescription || '',
        services: [],
      });
    }
    projectMap.get(svc.projectId).services.push(svc);
  }

  const projects = [];
  for (const group of projectMap.values()) {
    if (group.services.length === 0) continue;
    const operationalCount = group.services.filter((s) => s.status === 'operational').length;
    const downCount = group.services.filter((s) => s.status === 'down').length;
    const degradedCount = group.services.filter((s) => s.status === 'degraded').length;

    let status = 'operational';
    if (downCount > 0) status = 'down';
    else if (degradedCount > 0) status = 'degraded';

    const uptimes = group.services
      .map((s) => s.uptimePercent24h)
      .filter((u) => typeof u === 'number');
    const avgUptime24h = uptimes.length
      ? Number((uptimes.reduce((a, b) => a + b, 0) / uptimes.length).toFixed(2))
      : null;

    projects.push({
      id: group.id,
      name: group.name,
      description: group.description,
      status,
      operationalCount,
      degradedCount,
      downCount,
      totalCount: group.services.length,
      avgUptime24h,
      services: group.services,
    });
  }

  return projects;
}

export class MonitorEngine {
  constructor({ config, db, streamHub, alertService, logger }) {
    this.config = config;
    this.db = db;
    this.streamHub = streamHub;
    this.alertService = alertService;
    this.logger = logger;

    this.systemCollector = new SystemTelemetryCollector();
    this.envInfo = null;
    this.hostSummary = null;
    this.latestTelemetry = null;
    this.latestServices = [];
    this.latestSnapshot = null;

    this.running = false;
    this.telemetryTimer = null;
    this.probeTimer = null;
    this.pruneTimer = null;
  }

  async initialize({ runInitialProbes = true } = {}) {
    this.envInfo = await detectHostEnvironment(this.config);
    const bootRecord = this.db.recordHostBoot(this.envInfo);
    if (bootRecord.migrated) {
      this.logger?.info({ summary: bootRecord.summary }, 'Detected host environment migration');
    }

    this.hostSummary = sanitizeHostSummary(this.envInfo, this.config.monitors.privacy);
    await this.systemCollector.prime();
    // Brief pause so first CPU delta reading is meaningful
    await new Promise((r) => setTimeout(r, 150));

    await this.collectTelemetryTick();
    if (runInitialProbes) {
      await this.collectServicesTick();
    }
  }

  start() {
    if (this.running) return;
    this.running = true;

    const scheduleTelemetry = () => {
      if (!this.running) return;
      this.telemetryTimer = setTimeout(async () => {
        try {
          await this.collectTelemetryTick();
        } catch (err) {
          this.logger?.error({ err: err.message }, 'Telemetry tick failed');
        } finally {
          scheduleTelemetry();
        }
      }, this.config.env.TELEMETRY_INTERVAL_MS);
      this.telemetryTimer.unref();
    };

    const scheduleProbes = () => {
      if (!this.running) return;
      this.probeTimer = setTimeout(async () => {
        try {
          await this.collectServicesTick();
        } catch (err) {
          this.logger?.error({ err: err.message }, 'Service probe tick failed');
        } finally {
          scheduleProbes();
        }
      }, this.config.env.PROBE_INTERVAL_MS);
      this.probeTimer.unref();
    };

    this.pruneTimer = setInterval(() => {
      try {
        this.db.pruneOldRecords(this.config.env.RETENTION_HOURS);
      } catch (err) {
        this.logger?.warn({ err: err.message }, 'Retention pruning failed');
      }
    }, 60 * 60 * 1000);
    this.pruneTimer.unref();

    scheduleTelemetry();
    scheduleProbes();
  }

  stop() {
    this.running = false;
    if (this.telemetryTimer) clearTimeout(this.telemetryTimer);
    if (this.probeTimer) clearTimeout(this.probeTimer);
    if (this.pruneTimer) clearInterval(this.pruneTimer);
    this.telemetryTimer = null;
    this.probeTimer = null;
    this.pruneTimer = null;
  }

  async collectTelemetryTick() {
    const raw = await this.systemCollector.collect();
    this.db.insertTelemetry(raw);
    this.latestTelemetry = sanitizeTelemetry(
      raw,
      this.config.monitors.privacy,
      this.config.monitors.thresholds,
    );
    this.#rebuildSnapshot(true);
  }

  async collectServicesTick() {
    const caps = this.envInfo?.capabilities || {};
    const { projects, discovery, thresholds, privacy } = this.config.monitors;

    const [probeResults, systemdResults, dockerResults, pm2Results] = await Promise.all([
      collectProjectProbes(projects, thresholds),
      collectSystemdServices(discovery.systemd, caps.systemd),
      collectDockerServices(discovery.docker, caps.docker),
      collectPm2Services(discovery.pm2, caps.pm2),
    ]);

    const combined = [...probeResults, ...systemdResults, ...dockerResults, ...pm2Results];
    this.db.insertServiceChecks(combined);

    const sanitizedList = [];
    for (const svc of combined) {
      const transition = this.db.recordServiceTransition(svc, svc.checkedAt);
      if (transition.incident && this.alertService?.enabled) {
        this.alertService
          .notifyTransition(
            transition.transition,
            transition.incident,
            this.envInfo.environmentLabel,
          )
          .catch(() => {});
      }

      const history = this.db.getServiceHistory(svc.id, 24 * 60 * 60 * 1000, 36);
      sanitizedList.push(sanitizeService(svc, history, privacy));
    }

    this.latestServices = sanitizedList;
    this.#rebuildSnapshot(true);
  }

  #rebuildSnapshot(broadcast) {
    const overall = computeOverallHealth(
      this.latestServices,
      this.latestTelemetry,
      this.config.monitors.thresholds,
    );
    const projects = groupServicesByProject(
      this.latestServices,
      this.config.monitors.projects,
    );
    const incidents = this.db.getRecentIncidents(20);
    const hostEvents = this.db.getHostEvents(8);

    const snapshot = {
      updatedAt: Date.now(),
      refreshIntervals: {
        telemetryMs: this.config.env.TELEMETRY_INTERVAL_MS,
        probeMs: this.config.env.PROBE_INTERVAL_MS,
      },
      branding: this.config.branding,
      overall,
      host: this.hostSummary,
      telemetry: this.latestTelemetry,
      thresholds: this.config.monitors.thresholds,
      projects,
      incidents,
      hostEvents,
      alertingEnabled: Boolean(this.alertService?.enabled),
    };

    this.latestSnapshot = snapshot;
    if (broadcast && this.streamHub) {
      this.streamHub.broadcast('snapshot', snapshot);
    }
  }

  getSnapshot() {
    return this.latestSnapshot;
  }

  getTelemetryRange(rangeKey = '15m') {
    const windowMs = RANGE_WINDOWS[rangeKey] || RANGE_WINDOWS['15m'];
    return {
      range: RANGE_WINDOWS[rangeKey] ? rangeKey : '15m',
      points: this.db.getTelemetrySeries(windowMs, 120),
    };
  }

  getServiceDetail(serviceId) {
    const service = this.latestServices.find((s) => s.id === serviceId);
    if (!service) return null;
    const history24h = this.db.getServiceHistory(serviceId, 24 * 60 * 60 * 1000, 48);
    const history7d = this.db.getServiceHistory(serviceId, 7 * 24 * 60 * 60 * 1000, 28);
    const relatedIncidents = this.db
      .getRecentIncidents(30)
      .filter((inc) => inc.serviceId === serviceId)
      .slice(0, 10);

    return {
      service,
      history24h,
      history7d,
      incidents: relatedIncidents,
    };
  }
}
