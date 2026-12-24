export function formatBytes(bytes, decimals = 1) {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(Math.abs(bytes)) / Math.log(k)));
  const val = bytes / k ** i;
  return `${val.toFixed(i === 0 ? 0 : decimals)} ${sizes[i]}`;
}

export function formatThroughput(bps) {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return '0 B/s';
  if (bps < 1024) return `${Math.round(bps)} B/s`;
  if (bps < 1024 ** 2) return `${(bps / 1024).toFixed(1)} KB/s`;
  if (bps < 1024 ** 3) return `${(bps / 1024 ** 2).toFixed(2)} MB/s`;
  return `${(bps / 1024 ** 3).toFixed(2)} GB/s`;
}

export function formatUptime(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '—';
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function formatDurationMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

export function formatTimeShort(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatDateTime(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatRelativeAge(ts, nowMs = Date.now()) {
  if (!ts) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 3) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export const STATUS_META = {
  operational: {
    label: 'Operational',
    short: 'UP',
    dotClass: 'bg-[#22C55E]',
    badgeClass: 'bg-[#052E16] text-[#86EFAC] border-[#166534]',
    accentBorder: 'border-l-[#16A34A]',
    barClass: 'bg-[#16A34A] hover:bg-[#22C55E]',
  },
  degraded: {
    label: 'Degraded',
    short: 'WARN',
    dotClass: 'bg-[#F59E0B]',
    badgeClass: 'bg-[#451A03] text-[#FDE68A] border-[#92400E]',
    accentBorder: 'border-l-[#F59E0B]',
    barClass: 'bg-[#F59E0B] hover:bg-[#FBBF24]',
  },
  down: {
    label: 'Down',
    short: 'DOWN',
    dotClass: 'bg-[#EF4444]',
    badgeClass: 'bg-[#450A0A] text-[#FCA5A5] border-[#991B1B]',
    accentBorder: 'border-l-[#DC2626]',
    barClass: 'bg-[#DC2626] hover:bg-[#EF4444]',
  },
  major_outage: {
    label: 'Major Disruption',
    short: 'OUTAGE',
    dotClass: 'bg-[#EF4444]',
    badgeClass: 'bg-[#450A0A] text-[#FCA5A5] border-[#991B1B]',
    accentBorder: 'border-l-[#DC2626]',
    barClass: 'bg-[#DC2626] hover:bg-[#EF4444]',
  },
  no_data: {
    label: 'No Data',
    short: 'N/A',
    dotClass: 'bg-[#475569]',
    badgeClass: 'bg-[#1E293B] text-[#CBD5E1] border-[#334155]',
    accentBorder: 'border-l-[#475569]',
    barClass: 'bg-[#1E293B] hover:bg-[#334155]',
  },
};

export const SOURCE_LABELS = {
  http: 'HTTP',
  tcp: 'TCP',
  dns: 'DNS',
  systemd: 'systemd',
  docker: 'Docker',
  pm2: 'PM2',
};
