function labelForMount(mountPoint, index, exposeMountPaths) {
  if (exposeMountPaths) return mountPoint;
  if (mountPoint === '/') return 'Root Volume';
  if (mountPoint === '/home') return 'User Storage';
  if (mountPoint === '/var') return 'System Data';
  if (mountPoint === '/data' || mountPoint === '/mnt/data') return 'Data Volume';
  if (mountPoint === '/srv') return 'Service Volume';
  if (mountPoint === '/opt') return 'Application Volume';
  return `Storage Volume ${index + 1}`;
}

function isPrivateOrLocalHost(host) {
  if (!host) return true;
  const h = host.toLowerCase();
  if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)) {
    return true;
  }
  const m172 = /^172\.(\d+)\./.exec(h);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) {
    return true;
  }
  return false;
}

export function sanitizeTarget(service, privacy) {
  if (service.publicTarget) return service.publicTarget;

  if (service.sourceType === 'http') {
    if (!service.rawTarget) return 'HTTP Endpoint';
    try {
      const url = new URL(service.rawTarget);
      if (!privacy.exposeProbeTargets && isPrivateOrLocalHost(url.hostname)) {
        return `${url.protocol.replace(':', '').toUpperCase()} Local Endpoint`;
      }
      if (!privacy.exposeProbeTargets) {
        return `${url.protocol}//${url.hostname}`;
      }
      return `${url.origin}${url.pathname}`;
    } catch {
      return 'HTTP Endpoint';
    }
  }

  if (service.sourceType === 'tcp') {
    if (!privacy.exposeProbeTargets) return 'Protected Socket';
    return service.rawTarget || 'TCP Socket';
  }

  if (service.sourceType === 'dns') {
    return service.rawTarget || 'DNS Record';
  }

  return service.publicTarget || null;
}

export function sanitizeHostSummary(envInfo, privacy) {
  return {
    nodeAlias: envInfo.nodeAlias,
    hostname: privacy.exposeHostname ? envInfo.rawHostname : null,
    provider: envInfo.provider,
    providerLabel: envInfo.providerLabel,
    region: envInfo.region,
    environmentLabel: envInfo.environmentLabel,
    osLabel: envInfo.osLabel,
    arch: envInfo.arch,
    cpuModel: envInfo.cpuModel,
    cpuCores: envInfo.cpuCores,
    totalMemoryBytes: envInfo.totalMemoryBytes,
    capabilities: envInfo.capabilities,
  };
}

export function sanitizeTelemetry(rawTelemetry, privacy, thresholds) {
  const mounts = (rawTelemetry.mounts || []).map((m, idx) => {
    let status = 'operational';
    if (m.usedPercent >= thresholds.diskCriticalPercent) status = 'down';
    else if (m.usedPercent >= thresholds.diskWarnPercent) status = 'degraded';
    return {
      label: labelForMount(m.mountPoint, idx, privacy.exposeMountPaths),
      fsType: m.fsType,
      totalBytes: m.totalBytes,
      usedBytes: m.usedBytes,
      availableBytes: m.availableBytes,
      usedPercent: m.usedPercent,
      status,
    };
  });

  return {
    ts: rawTelemetry.ts,
    uptimeSeconds: rawTelemetry.uptimeSeconds,
    cpuPercent: rawTelemetry.cpuPercent,
    coreCount: rawTelemetry.coreCount,
    corePercents: rawTelemetry.corePercents,
    loadAvg: rawTelemetry.loadAvg,
    memoryPercent: rawTelemetry.memoryPercent,
    memoryUsedBytes: rawTelemetry.memoryUsedBytes,
    memoryTotalBytes: rawTelemetry.memoryTotalBytes,
    memoryAvailableBytes: rawTelemetry.memoryAvailableBytes,
    memoryCachedBytes: rawTelemetry.memoryCachedBytes,
    swapTotalBytes: rawTelemetry.swapTotalBytes,
    swapUsedBytes: rawTelemetry.swapUsedBytes,
    swapPercent: rawTelemetry.swapPercent,
    diskMaxPercent: rawTelemetry.diskMaxPercent,
    mounts,
    networkRxBps: rawTelemetry.networkRxBps,
    networkTxBps: rawTelemetry.networkTxBps,
    activeInterfaces: rawTelemetry.activeInterfaces,
    temperatureC: rawTelemetry.temperatureC,
  };
}

export function sanitizeService(service, history, privacy) {
  return {
    id: service.id,
    name: service.name,
    projectId: service.projectId,
    projectName: service.projectName,
    sourceType: service.sourceType,
    status: service.status,
    latencyMs: service.latencyMs,
    summary: service.summary,
    targetLabel: sanitizeTarget(service, privacy),
    checkedAt: service.checkedAt,
    meta: service.meta || {},
    uptimePercent24h: history?.uptimePercent ?? null,
    totalChecks24h: history?.totalChecks ?? 0,
    buckets: history?.buckets ?? [],
    recentSamples: history?.recentSamples ?? [],
  };
}
