import fs from 'node:fs/promises';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const IGNORED_FS_TYPES = new Set([
  'tmpfs',
  'devtmpfs',
  'overlay',
  'squashfs',
  'proc',
  'sysfs',
  'cgroup',
  'cgroup2',
  'efivarfs',
  'tracefs',
  'debugfs',
  'ramfs',
  'autofs',
  'devpts',
  'mqueue',
  'hugetlbfs',
  'pstore',
  'securityfs',
  'configfs',
  'fusectl',
  'fuse.lxcfs',
  'fuse.gvfsd-fuse',
  'fuse.portal',
  'nsfs',
]);

function parseCpuTimes(statText) {
  const result = { total: null, cores: [] };
  for (const line of statText.split(/\r?\n/)) {
    if (!line.startsWith('cpu')) continue;
    const parts = line.trim().split(/\s+/);
    const label = parts[0];
    const values = parts.slice(1).map((n) => Number(n) || 0);
    if (values.length < 4) continue;
    const idle = values[3] + (values[4] || 0);
    const total = values.reduce((acc, v) => acc + v, 0);
    if (label === 'cpu') {
      result.total = { idle, total };
    } else if (/^cpu\d+$/.test(label)) {
      result.cores.push({ id: label, idle, total });
    }
  }
  return result;
}

function calcPercent(prev, curr) {
  if (!prev || !curr) return 0;
  const totalDelta = curr.total - prev.total;
  const idleDelta = curr.idle - prev.idle;
  if (totalDelta <= 0) return 0;
  const busy = Math.max(0, Math.min(100, ((totalDelta - idleDelta) / totalDelta) * 100));
  return Number(busy.toFixed(1));
}

function parseMemInfo(text) {
  const map = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^([A-Za-z0-9_()]+):\s+(\d+)/.exec(line);
    if (match) {
      map[match[1]] = Number(match[2]) * 1024;
    }
  }
  const totalBytes = map.MemTotal || os.totalmem();
  const availableBytes =
    map.MemAvailable !== undefined
      ? map.MemAvailable
      : (map.MemFree || os.freemem()) + (map.Buffers || 0) + (map.Cached || 0);
  const usedBytes = Math.max(0, totalBytes - availableBytes);
  const cachedBytes = (map.Buffers || 0) + (map.Cached || 0);
  const memoryPercent = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0;

  const swapTotalBytes = map.SwapTotal || 0;
  const swapFreeBytes = map.SwapFree || 0;
  const swapUsedBytes = Math.max(0, swapTotalBytes - swapFreeBytes);
  const swapPercent =
    swapTotalBytes > 0 ? Number(((swapUsedBytes / swapTotalBytes) * 100).toFixed(1)) : 0;

  return {
    totalBytes,
    usedBytes,
    availableBytes,
    cachedBytes,
    memoryPercent,
    swapTotalBytes,
    swapUsedBytes,
    swapPercent,
  };
}

function parseNetDev(text) {
  let rxBytes = 0;
  let txBytes = 0;
  let activeInterfaces = 0;

  const lines = text.split(/\r?\n/).slice(2);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) continue;
    const iface = trimmed.slice(0, colon).trim();
    if (
      iface === 'lo' ||
      iface.startsWith('veth') ||
      iface.startsWith('br-') ||
      iface.startsWith('docker')
    ) {
      continue;
    }
    const cols = trimmed
      .slice(colon + 1)
      .trim()
      .split(/\s+/);
    const rx = Number(cols[0]) || 0;
    const tx = Number(cols[8]) || 0;
    if (rx > 0 || tx > 0) {
      activeInterfaces += 1;
    }
    rxBytes += rx;
    txBytes += tx;
  }

  return { rxBytes, txBytes, activeInterfaces };
}

async function readTemperatureC() {
  try {
    const entries = await fs.readdir('/sys/class/thermal');
    const zones = entries.filter((name) => name.startsWith('thermal_zone'));
    const readings = [];

    for (const zone of zones.slice(0, 12)) {
      try {
        const [type, rawTemp] = await Promise.all([
          fs.readFile(`/sys/class/thermal/${zone}/type`, 'utf8').catch(() => ''),
          fs.readFile(`/sys/class/thermal/${zone}/temp`, 'utf8'),
        ]);
        const value = Number(rawTemp.trim());
        if (!Number.isFinite(value) || value <= 0) continue;
        const c = value > 1000 ? value / 1000 : value;
        if (c > 5 && c < 125) {
          readings.push({ type: type.trim().toLowerCase(), c });
        }
      } catch {
        // Ignore unreadable zone
      }
    }

    if (!readings.length) return null;
    const preferred = readings.find(
      (r) =>
        r.type.includes('pkg') ||
        r.type.includes('cpu') ||
        r.type.includes('x86') ||
        r.type.includes('soc') ||
        r.type.includes('tctl'),
    );
    return Number((preferred || readings[0]).c.toFixed(1));
  } catch {
    return null;
  }
}

async function readDiskMounts() {
  try {
    const { stdout } = await execFileAsync('df', ['-PTB1'], {
      timeout: 2000,
      maxBuffer: 512 * 1024,
    });
    const lines = stdout.trim().split(/\r?\n/).slice(1);
    const seenDevices = new Set();
    const mounts = [];

    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 7) continue;
      const [filesystem, fsType, totalStr, usedStr, availStr, _pct, ...mountParts] = parts;
      const mountPoint = mountParts.join(' ');
      if (IGNORED_FS_TYPES.has(fsType)) continue;
      if (
        mountPoint.startsWith('/snap/') ||
        mountPoint.startsWith('/boot/efi') ||
        mountPoint.startsWith('/run/') ||
        mountPoint.startsWith('/sys/') ||
        mountPoint.startsWith('/proc/')
      ) {
        continue;
      }
      if (filesystem.startsWith('/dev/loop')) continue;

      const totalBytes = Number(totalStr) || 0;
      const usedBytes = Number(usedStr) || 0;
      const availableBytes = Number(availStr) || 0;
      if (totalBytes < 512 * 1024 * 1024) continue; // Ignore tiny virtual partitions < 512MB

      const dedupeKey = `${filesystem}:${totalBytes}`;
      if (seenDevices.has(dedupeKey)) continue;
      seenDevices.add(dedupeKey);

      const usedPercent = Number(((usedBytes / totalBytes) * 100).toFixed(1));
      mounts.push({
        mountPoint,
        fsType,
        totalBytes,
        usedBytes,
        availableBytes,
        usedPercent,
      });
    }

    mounts.sort((a, b) => (a.mountPoint === '/' ? -1 : b.mountPoint === '/' ? 1 : b.totalBytes - a.totalBytes));
    return mounts.slice(0, 6);
  } catch {
    return [];
  }
}

export class SystemTelemetryCollector {
  constructor() {
    this.prevCpu = null;
    this.prevNet = null;
    this.prevNetTs = null;
    this.cachedMounts = [];
    this.lastMountReadTs = 0;
  }

  async prime() {
    const [statText, netText] = await Promise.all([
      fs.readFile('/proc/stat', 'utf8').catch(() => ''),
      fs.readFile('/proc/net/dev', 'utf8').catch(() => ''),
    ]);
    if (statText) {
      this.prevCpu = parseCpuTimes(statText);
    }
    if (netText) {
      this.prevNet = parseNetDev(netText);
      this.prevNetTs = Date.now();
    }
  }

  async collect() {
    const now = Date.now();
    const shouldRefreshMounts = now - this.lastMountReadTs > 25000 || this.cachedMounts.length === 0;

    const [statText, memText, netText, temperatureC, mounts] = await Promise.all([
      fs.readFile('/proc/stat', 'utf8').catch(() => ''),
      fs.readFile('/proc/meminfo', 'utf8').catch(() => ''),
      fs.readFile('/proc/net/dev', 'utf8').catch(() => ''),
      readTemperatureC(),
      shouldRefreshMounts ? readDiskMounts() : Promise.resolve(this.cachedMounts),
    ]);

    if (shouldRefreshMounts) {
      this.cachedMounts = mounts;
      this.lastMountReadTs = now;
    }

    let cpuPercent = 0;
    let corePercents = [];
    if (statText) {
      const currCpu = parseCpuTimes(statText);
      if (this.prevCpu) {
        cpuPercent = calcPercent(this.prevCpu.total, currCpu.total);
        corePercents = currCpu.cores.map((core, idx) =>
          calcPercent(this.prevCpu.cores[idx], core),
        );
      } else {
        const load1 = os.loadavg()[0] || 0;
        cpuPercent = Number(Math.min(100, (load1 / Math.max(1, os.cpus().length)) * 100).toFixed(1));
      }
      this.prevCpu = currCpu;
    }

    const mem = memText
      ? parseMemInfo(memText)
      : {
          totalBytes: os.totalmem(),
          usedBytes: Math.max(0, os.totalmem() - os.freemem()),
          availableBytes: os.freemem(),
          cachedBytes: 0,
          memoryPercent: Number((((os.totalmem() - os.freemem()) / os.totalmem()) * 100).toFixed(1)),
          swapTotalBytes: 0,
          swapUsedBytes: 0,
          swapPercent: 0,
        };

    let networkRxBps = 0;
    let networkTxBps = 0;
    let activeInterfaces = 0;

    if (netText) {
      const currNet = parseNetDev(netText);
      activeInterfaces = currNet.activeInterfaces;
      if (this.prevNet && this.prevNetTs) {
        const elapsedSec = Math.max(0.25, (now - this.prevNetTs) / 1000);
        networkRxBps = Math.max(0, Math.round((currNet.rxBytes - this.prevNet.rxBytes) / elapsedSec));
        networkTxBps = Math.max(0, Math.round((currNet.txBytes - this.prevNet.txBytes) / elapsedSec));
      }
      this.prevNet = currNet;
      this.prevNetTs = now;
    }

    const loadAvg = os.loadavg().map((n) => Number(n.toFixed(2)));
    const diskMaxPercent = mounts.length
      ? Math.max(...mounts.map((m) => m.usedPercent))
      : 0;

    return {
      ts: now,
      uptimeSeconds: Math.floor(os.uptime()),
      cpuPercent,
      coreCount: os.cpus().length,
      corePercents,
      loadAvg,
      memoryPercent: mem.memoryPercent,
      memoryUsedBytes: mem.usedBytes,
      memoryTotalBytes: mem.totalBytes,
      memoryAvailableBytes: mem.availableBytes,
      memoryCachedBytes: mem.cachedBytes,
      swapTotalBytes: mem.swapTotalBytes,
      swapUsedBytes: mem.swapUsedBytes,
      swapPercent: mem.swapPercent,
      diskMaxPercent,
      mounts,
      networkRxBps,
      networkTxBps,
      activeInterfaces,
      temperatureC,
    };
  }
}
