import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Info,
  XCircle,
} from 'lucide-react';
import { formatUptime, STATUS_META } from '../utils/format.js';

export function OverviewBanner({ overall, host, telemetry, announcement }) {
  const status = overall?.status || 'operational';
  const meta = STATUS_META[status] || STATUS_META.operational;

  const StatusIcon =
    status === 'operational'
      ? CheckCircle2
      : status === 'degraded'
        ? AlertTriangle
        : XCircle;

  const iconColor =
    status === 'operational'
      ? 'text-[#22C55E]'
      : status === 'degraded'
        ? 'text-[#F59E0B]'
        : 'text-[#EF4444]';

  const counts = overall?.counts || { total: 0, operational: 0, degraded: 0, down: 0 };

  const activeCaps = [];
  if (host?.capabilities?.probes) activeCaps.push('HTTP/TCP/DNS');
  if (host?.capabilities?.systemd) activeCaps.push('systemd');
  if (host?.capabilities?.docker) activeCaps.push('Docker');
  if (host?.capabilities?.pm2) activeCaps.push('PM2');

  return (
    <section aria-label="System health overview" className="space-y-3">
      {announcement && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-lg border border-[#1E3A5F] bg-[#0B192C] px-4 py-3 text-sm text-[#E0F2FE]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#F8FAFC]">{announcement.title}</p>
            <p className="mt-0.5 text-xs text-[#BAE6FD]">{announcement.message}</p>
          </div>
        </div>
      )}

      <div
        className={`rounded-xl border border-[#1E293B] border-l-4 bg-[#0F1623] p-4 sm:p-5 ${meta.accentBorder}`}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div
              className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#1E293B] bg-[#080C14]"
              aria-hidden="true"
            >
              <StatusIcon className={`h-5 w-5 ${iconColor}`} strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-[#F8FAFC] sm:text-xl">
                  {overall?.headline || 'All Systems Operational'}
                </h2>
              </div>
              <p className="mt-1 text-sm text-[#CBD5E1]">
                {overall?.subline || 'Monitoring host telemetry and configured services.'}
              </p>
              {activeCaps.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                    Active Collectors:
                  </span>
                  {activeCaps.map((cap) => (
                    <span
                      key={cap}
                      className="rounded border border-[#1E293B] bg-[#080C14] px-2 py-0.5 font-mono text-[11px] text-[#CBD5E1]"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 border-t border-[#1E293B] pt-4 sm:gap-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                Services
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums sm:text-xl">
                <span className="text-[#22C55E]">{counts.operational}</span>
                <span className="text-[#64748B]">/{counts.total}</span>
              </div>
              <div className="text-[11px] text-[#94A3B8]">
                {counts.down > 0
                  ? `${counts.down} down`
                  : counts.degraded > 0
                    ? `${counts.degraded} warn`
                    : 'healthy'}
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                <Clock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                <span>Uptime</span>
              </div>
              <div className="mt-1 truncate font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums sm:text-xl">
                {formatUptime(telemetry?.uptimeSeconds)}
              </div>
              <div className="truncate text-[11px] text-[#94A3B8]">
                {host?.nodeAlias || 'Host Node'}
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                <Cpu className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                <span>Load 1m</span>
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums sm:text-xl">
                {telemetry?.loadAvg ? telemetry.loadAvg[0].toFixed(2) : '—'}
              </div>
              <div className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                {host?.cpuCores ? `${host.cpuCores} vCPU` : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
