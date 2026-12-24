import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'service';
}

function isAllowedName(name, policy) {
  const lower = name.toLowerCase();
  const denied = (policy.denylist || []).some((pattern) =>
    lower.includes(pattern.toLowerCase()),
  );
  if (denied) return false;

  if (policy.mode === 'allowlist') {
    return (policy.allowlist || []).some(
      (allowed) => allowed.toLowerCase() === lower,
    );
  }
  return true;
}

export async function collectSystemdServices(systemdConfig, enabled) {
  if (!enabled || !systemdConfig.enabled || !systemdConfig.units.length) {
    return [];
  }

  const allowedUnits = systemdConfig.units.filter(
    (entry) =>
      !(systemdConfig.denylist || []).some(
        (d) => d.toLowerCase() === entry.unit.toLowerCase(),
      ),
  );
  if (!allowedUnits.length) return [];

  try {
    const unitNames = allowedUnits.map((u) => u.unit);
    const { stdout } = await execFileAsync(
      'systemctl',
      [
        'show',
        ...unitNames,
        '--property=Id,LoadState,ActiveState,SubState,NRestarts',
        '--no-pager',
      ],
      { timeout: 2500, maxBuffer: 512 * 1024 },
    );

    const blocks = stdout.trim().split(/\n\n+/);
    const byId = new Map();
    for (const block of blocks) {
      const props = {};
      for (const line of block.split(/\r?\n/)) {
        const idx = line.indexOf('=');
        if (idx > 0) {
          props[line.slice(0, idx)] = line.slice(idx + 1);
        }
      }
      if (props.Id) {
        byId.set(props.Id, props);
      }
    }

    const checkedAt = Date.now();
    const services = [];

    for (const entry of allowedUnits) {
      const props = byId.get(entry.unit);
      // Gracefully skip services not installed on the current host (portable EC2 <-> Local!)
      if (!props || props.LoadState === 'not-found') continue;

      const activeState = props.ActiveState || 'unknown';
      const subState = props.SubState || 'unknown';
      const restarts = Number(props.NRestarts) || 0;

      let status = 'down';
      let summary = `systemd ${activeState} (${subState})`;

      if (activeState === 'active') {
        status = 'operational';
        summary = `Active (${subState})`;
      } else if (activeState === 'activating' || activeState === 'reloading') {
        status = 'degraded';
        summary = `Transitioning (${activeState})`;
      } else if (activeState === 'failed') {
        status = 'down';
        summary = `Failed (${subState})`;
      } else {
        status = 'down';
        summary = `Inactive (${subState})`;
      }

      services.push({
        id: `systemd:${slugify(entry.unit)}`,
        name: entry.name,
        projectId: `project:${slugify(entry.project)}`,
        projectName: entry.project,
        projectDescription: 'Host-managed Linux systemd units',
        sourceType: 'systemd',
        status,
        latencyMs: null,
        summary,
        checkedAt,
        rawTarget: entry.unit,
        publicTarget: entry.unit,
        meta: {
          activeState,
          subState,
          restarts,
        },
      });
    }

    return services;
  } catch {
    return [];
  }
}

function parseDockerLabels(labelString) {
  const map = {};
  if (!labelString) return map;
  for (const pair of labelString.split(',')) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      map[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
    }
  }
  return map;
}

function parseSizeToBytes(sizeText) {
  if (!sizeText) return null;
  const match = /([\d.]+)\s*([KMGTP]?i?B)/i.exec(sizeText.trim());
  if (!match) return null;
  const val = Number(match[1]);
  const unit = match[2].toUpperCase();
  const mult = {
    B: 1,
    KB: 1e3,
    KIB: 1024,
    MB: 1e6,
    MIB: 1024 ** 2,
    GB: 1e9,
    GIB: 1024 ** 3,
    TB: 1e12,
    TIB: 1024 ** 4,
  };
  return Math.round(val * (mult[unit] || 1));
}

export async function collectDockerServices(dockerConfig, enabled) {
  if (!enabled || !dockerConfig.enabled) return [];

  try {
    const { stdout: psOut } = await execFileAsync(
      'docker',
      ['ps', '-a', '--format', '{{json .}}'],
      { timeout: 2500, maxBuffer: 1024 * 1024 },
    );

    const containers = psOut
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    if (!containers.length) return [];

    // Fetch lightweight stats snapshot for running containers (best-effort)
    const statsByName = new Map();
    try {
      const { stdout: statsOut } = await execFileAsync(
        'docker',
        ['stats', '--no-stream', '--format', '{{json .}}'],
        { timeout: 3000, maxBuffer: 1024 * 1024 },
      );
      for (const line of statsOut.trim().split(/\r?\n/).filter(Boolean)) {
        try {
          const row = JSON.parse(line);
          if (row.Name) {
            const cpu = Number(String(row.CPUPerc || '0').replace(/%/g, '')) || 0;
            const memUsedText = String(row.MemUsage || '').split('/')[0] || '';
            statsByName.set(row.Name, {
              cpuPercent: Number(cpu.toFixed(1)),
              memoryBytes: parseSizeToBytes(memUsedText),
            });
          }
        } catch {
          // Ignore malformed stats line
        }
      }
    } catch {
      // Stats optional
    }

    const checkedAt = Date.now();
    const services = [];

    for (const c of containers) {
      const rawName = String(c.Names || '').replace(/^\//, '');
      if (!rawName) continue;
      const labels = parseDockerLabels(c.Labels);
      if (labels['localsrv.public'] === 'false') continue;
      if (dockerConfig.requirePublicLabel && labels['localsrv.public'] !== 'true') continue;
      if (!isAllowedName(rawName, dockerConfig)) continue;

      const state = String(c.State || '').toLowerCase();
      const statusText = String(c.Status || '');
      const isUnhealthy = statusText.toLowerCase().includes('unhealthy');
      const isStarting = statusText.toLowerCase().includes('starting');

      let status = 'down';
      let summary = statusText || state || 'Stopped';
      if (state === 'running') {
        if (isUnhealthy) {
          status = 'degraded';
          summary = 'Running (unhealthy)';
        } else if (isStarting) {
          status = 'degraded';
          summary = 'Starting health check';
        } else {
          status = 'operational';
          summary = statusText.replace(/\s*\(healthy\)/i, '') || 'Running';
        }
      } else if (state === 'restarting' || state === 'paused') {
        status = 'degraded';
        summary = `Container ${state}`;
      }

      const displayName =
        labels['localsrv.name'] || dockerConfig.aliases[rawName] || rawName;
      const projectName =
        labels['localsrv.project'] || dockerConfig.defaultProject || 'Docker Services';
      const stats = statsByName.get(rawName) || null;
      // Strip private registry prefix from image name for cleaner public display
      const imageSafe = String(c.Image || '')
        .split('/')
        .slice(-1)[0]
        .split('@')[0];

      services.push({
        id: `docker:${slugify(rawName)}`,
        name: displayName,
        projectId: `project:${slugify(projectName)}`,
        projectName,
        projectDescription: 'Containerized application workloads',
        sourceType: 'docker',
        status,
        latencyMs: null,
        summary,
        checkedAt,
        rawTarget: rawName,
        publicTarget: imageSafe || null,
        meta: {
          containerState: state,
          cpuPercent: stats?.cpuPercent ?? null,
          memoryBytes: stats?.memoryBytes ?? null,
        },
      });
    }

    return services;
  } catch {
    return [];
  }
}

export async function collectPm2Services(pm2Config, enabled) {
  if (!enabled || !pm2Config.enabled) return [];

  try {
    const { stdout } = await execFileAsync('pm2', ['jlist'], {
      timeout: 2500,
      maxBuffer: 1024 * 1024,
    });
    const list = JSON.parse(stdout || '[]');
    if (!Array.isArray(list) || !list.length) return [];

    // Aggregate cluster instances by process name
    const grouped = new Map();
    for (const proc of list) {
      const rawName = String(proc?.name || '').trim();
      if (!rawName || !isAllowedName(rawName, pm2Config)) continue;

      const pm2Env = proc.pm2_env || {};
      const procStatus = String(pm2Env.status || 'unknown').toLowerCase();
      const cpu = Number(proc.monit?.cpu) || 0;
      const memoryBytes = Number(proc.monit?.memory) || 0;
      const restarts = Number(pm2Env.restart_time) || 0;
      const pmUptime = Number(pm2Env.pm_uptime) || 0;
      const uptimeMs = pmUptime > 0 ? Math.max(0, Date.now() - pmUptime) : 0;

      if (!grouped.has(rawName)) {
        grouped.set(rawName, {
          rawName,
          instances: 0,
          online: 0,
          launching: 0,
          cpuPercent: 0,
          memoryBytes: 0,
          restarts: 0,
          maxUptimeMs: 0,
        });
      }
      const g = grouped.get(rawName);
      g.instances += 1;
      if (procStatus === 'online') g.online += 1;
      else if (procStatus === 'launching') g.launching += 1;
      g.cpuPercent += cpu;
      g.memoryBytes += memoryBytes;
      g.restarts += restarts;
      g.maxUptimeMs = Math.max(g.maxUptimeMs, uptimeMs);
    }

    const checkedAt = Date.now();
    const services = [];

    for (const g of grouped.values()) {
      let status = 'down';
      let summary = `Offline (0/${g.instances} online)`;
      if (g.online === g.instances && g.instances > 0) {
        status = 'operational';
        summary =
          g.instances > 1 ? `Online (${g.online}/${g.instances} cluster)` : 'Online';
      } else if (g.online > 0 || g.launching > 0) {
        status = 'degraded';
        summary = `Partial (${g.online}/${g.instances} online)`;
      }

      const displayName = pm2Config.aliases[g.rawName] || g.rawName;
      const projectName = pm2Config.defaultProject || 'Node.js Apps';

      services.push({
        id: `pm2:${slugify(g.rawName)}`,
        name: displayName,
        projectId: `project:${slugify(projectName)}`,
        projectName,
        projectDescription: 'PM2 managed Node.js application processes',
        sourceType: 'pm2',
        status,
        latencyMs: null,
        summary,
        checkedAt,
        rawTarget: g.rawName,
        publicTarget: `${g.instances} ${g.instances === 1 ? 'instance' : 'instances'}`,
        meta: {
          instances: g.instances,
          onlineInstances: g.online,
          cpuPercent: Number(g.cpuPercent.toFixed(1)),
          memoryBytes: g.memoryBytes,
          restarts: g.restarts,
          uptimeSeconds: Math.floor(g.maxUptimeMs / 1000),
        },
      });
    }

    return services;
  } catch {
    return [];
  }
}
