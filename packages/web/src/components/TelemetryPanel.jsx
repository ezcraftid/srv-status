import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Cpu,
  HardDrive,
  MemoryStick,
  Network,
  Server,
  Thermometer,
} from 'lucide-react';
import {
  formatBytes,
  formatThroughput,
  formatTimeShort,
} from '../utils/format.js';

const RANGES = ['15m', '1h', '6h', '24h'];

function CustomTooltip({ active, payload, label, mode }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-[#334155] bg-[#080C14]/95 px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 font-mono text-[11px] text-[#94A3B8] tabular-nums">
        {formatTimeShort(label)}
      </div>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.dataKey} className="flex items-center justify-between gap-4 font-mono tabular-nums">
            <span className="flex items-center gap-1.5 text-[#CBD5E1]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
                aria-hidden="true"
              />
              {entry.name}
            </span>
            <span className="font-semibold text-[#F8FAFC]">
              {mode === 'network'
                ? formatThroughput(entry.value)
                : `${Number(entry.value).toFixed(1)}%`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TelemetryPanel({ telemetry, host, series, range, onRangeChange, thresholds }) {
  const [chartMode, setChartMode] = useState('compute'); // compute | network

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const stats = useMemo(() => {
    if (!series?.length) {
      return { avgCpu: 0, peakCpu: 0, avgMem: 0, peakNet: 0 };
    }
    let cpuSum = 0;
    let peakCpu = 0;
    let memSum = 0;
    let peakNet = 0;
    for (const p of series) {
      cpuSum += p.cpuPercent || 0;
      if ((p.cpuPercent || 0) > peakCpu) peakCpu = p.cpuPercent || 0;
      memSum += p.memoryPercent || 0;
      const netTotal = (p.networkRxBps || 0) + (p.networkTxBps || 0);
      if (netTotal > peakNet) peakNet = netTotal;
    }
    return {
      avgCpu: (cpuSum / series.length).toFixed(1),
      peakCpu: peakCpu.toFixed(1),
      avgMem: (memSum / series.length).toFixed(1),
      peakNet,
    };
  }, [series]);

  const cpuWarn = thresholds?.cpuWarnPercent ?? 80;
  const memWarn = thresholds?.memoryWarnPercent ?? 82;

  return (
    <section
      aria-label="Host telemetry"
      className="grid grid-cols-1 gap-4 lg:grid-cols-12"
    >
      {/* Left 8-col: Primary Time-Series Telemetry Console */}
      <div className="flex flex-col rounded-xl border border-[#1E293B] bg-[#0F1623] p-4 sm:p-5 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-[#F8FAFC]">
              Live Host Telemetry
            </h3>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Real-time compute, memory, and network throughput sampling
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-lg border border-[#1E293B] bg-[#080C14] p-0.5"
              role="tablist"
              aria-label="Telemetry chart view"
            >
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === 'compute'}
                onClick={() => setChartMode('compute')}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  chartMode === 'compute'
                    ? 'bg-[#151E2E] text-[#F8FAFC]'
                    : 'text-[#94A3B8] hover:text-[#CBD5E1]'
                }`}
              >
                CPU &amp; RAM
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === 'network'}
                onClick={() => setChartMode('network')}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  chartMode === 'network'
                    ? 'bg-[#151E2E] text-[#F8FAFC]'
                    : 'text-[#94A3B8] hover:text-[#CBD5E1]'
                }`}
              >
                Network I/O
              </button>
            </div>

            <div
              className="inline-flex rounded-lg border border-[#1E293B] bg-[#080C14] p-0.5"
              role="group"
              aria-label="Time window"
            >
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRangeChange(r)}
                  aria-pressed={range === r}
                  className={`cursor-pointer rounded-md px-2 py-1 font-mono text-xs transition-colors ${
                    range === r
                      ? 'bg-[#151E2E] font-semibold text-[#22C55E]'
                      : 'text-[#94A3B8] hover:text-[#CBD5E1]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Inline Headline Telemetry Readout */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[#1E293B] bg-[#080C14]/70 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <Cpu className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" strokeWidth={1.75} aria-hidden="true" />
                <span>CPU<span className="hidden sm:inline"> Usage</span></span>
              </span>
              {telemetry?.temperatureC !== null && telemetry?.temperatureC !== undefined && (
                <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[11px] text-[#CBD5E1] tabular-nums">
                  <Thermometer className="h-3 w-3 text-[#F59E0B]" strokeWidth={1.75} aria-hidden="true" />
                  {telemetry.temperatureC}°C
                </span>
              )}
            </div>
            <div
              className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                (telemetry?.cpuPercent ?? 0) >= cpuWarn ? 'text-[#F59E0B]' : 'text-[#F8FAFC]'
              }`}
            >
              {telemetry ? `${telemetry.cpuPercent.toFixed(1)}%` : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[#94A3B8] tabular-nums">
              load {telemetry?.loadAvg ? telemetry.loadAvg.join(' / ') : '—'}
            </div>
          </div>

          <div className="rounded-lg border border-[#1E293B] bg-[#080C14]/70 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <MemoryStick className="h-3.5 w-3.5 text-[#A78BFA]" strokeWidth={1.75} aria-hidden="true" />
              Memory
            </div>
            <div
              className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                (telemetry?.memoryPercent ?? 0) >= memWarn ? 'text-[#F59E0B]' : 'text-[#F8FAFC]'
              }`}
            >
              {telemetry ? `${telemetry.memoryPercent.toFixed(1)}%` : '—'}
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-[#94A3B8] tabular-nums">
              {telemetry
                ? `${formatBytes(telemetry.memoryUsedBytes)} / ${formatBytes(telemetry.memoryTotalBytes)}`
                : '—'}
            </div>
          </div>

          <div className="rounded-lg border border-[#1E293B] bg-[#080C14]/70 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <ArrowDownToLine className="h-3.5 w-3.5 text-[#38BDF8]" strokeWidth={1.75} aria-hidden="true" />
              Network RX
            </div>
            <div className="mt-1 font-mono text-xl font-semibold text-[#F8FAFC] tabular-nums">
              {telemetry ? formatThroughput(telemetry.networkRxBps) : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[#94A3B8] tabular-nums">
              {telemetry?.activeInterfaces || 0} active link{telemetry?.activeInterfaces === 1 ? '' : 's'}
            </div>
          </div>

          <div className="rounded-lg border border-[#1E293B] bg-[#080C14]/70 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <ArrowUpFromLine className="h-3.5 w-3.5 text-[#A78BFA]" strokeWidth={1.75} aria-hidden="true" />
              Network TX
            </div>
            <div className="mt-1 font-mono text-xl font-semibold text-[#F8FAFC] tabular-nums">
              {telemetry ? formatThroughput(telemetry.networkTxBps) : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[#94A3B8] tabular-nums">
              Swap {telemetry ? `${telemetry.swapPercent.toFixed(0)}%` : '—'}
            </div>
          </div>
        </div>

        {/* Time-Series Chart */}
        <div className="mt-4 h-[230px] w-full sm:h-[260px]" aria-label="Telemetry time series chart">
          {series.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'compute' ? (
                <AreaChart data={series} margin={{ top: 8, right: 24, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="cpuFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22C55E" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#22C55E" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="memFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#A78BFA" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#A78BFA" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="ts"
                    tickFormatter={(v) => (range === '15m' ? formatTimeShort(v) : formatTimeShort(v).slice(0, 5))}
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'Fira Code, monospace' }}
                    minTickGap={52}
                    padding={{ left: 4, right: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'Fira Code, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<CustomTooltip mode="compute" />} />
                  <Area
                    type="monotone"
                    dataKey="cpuPercent"
                    name="CPU"
                    stroke="#22C55E"
                    strokeWidth={2}
                    fill="url(#cpuFill)"
                    dot={false}
                    isAnimationActive={!prefersReducedMotion}
                  />
                  <Area
                    type="monotone"
                    dataKey="memoryPercent"
                    name="Memory"
                    stroke="#A78BFA"
                    strokeWidth={2}
                    fill="url(#memFill)"
                    dot={false}
                    isAnimationActive={!prefersReducedMotion}
                  />
                </AreaChart>
              ) : (
                <AreaChart data={series} margin={{ top: 8, right: 24, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="rxFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="txFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#A78BFA" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#A78BFA" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="ts"
                    tickFormatter={(v) => (range === '15m' ? formatTimeShort(v) : formatTimeShort(v).slice(0, 5))}
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'Fira Code, monospace' }}
                    minTickGap={52}
                    padding={{ left: 4, right: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatThroughput(v)}
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'Fira Code, monospace' }}
                    width={68}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<CustomTooltip mode="network" />} />
                  <Area
                    type="monotone"
                    dataKey="networkRxBps"
                    name="Inbound RX"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    fill="url(#rxFill)"
                    dot={false}
                    isAnimationActive={!prefersReducedMotion}
                  />
                  <Area
                    type="monotone"
                    dataKey="networkTxBps"
                    name="Outbound TX"
                    stroke="#A78BFA"
                    strokeWidth={2}
                    fill="url(#txFill)"
                    dot={false}
                    isAnimationActive={!prefersReducedMotion}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#1E293B] text-xs text-[#94A3B8]">
              Collecting initial telemetry window...
            </div>
          )}
        </div>

        {/* Footer Metric Strip (grounded in 21st Real-time Analytics + Progress Metric Card) */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#1E293B] pt-3 font-mono text-xs text-[#94A3B8] tabular-nums">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              Avg CPU <strong className="text-[#F8FAFC]">{stats.avgCpu}%</strong>
            </span>
            <span>
              Peak CPU <strong className="text-[#F8FAFC]">{stats.peakCpu}%</strong>
            </span>
            <span>
              Avg RAM <strong className="text-[#F8FAFC]">{stats.avgMem}%</strong>
            </span>
            {chartMode === 'network' && (
              <span>
                Peak Net <strong className="text-[#F8FAFC]">{formatThroughput(stats.peakNet)}</strong>
              </span>
            )}
          </div>
          <span>{series.length} samples ({range})</span>
        </div>
      </div>

      {/* Right 4-col: Storage Volumes & Host Spec Stack */}
      <div className="flex flex-col gap-4 lg:col-span-4">
        {/* Storage Volumes */}
        <div className="flex-1 rounded-xl border border-[#1E293B] bg-[#0F1623] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[#38BDF8]" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Storage Volumes</h3>
            </div>
            <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
              {telemetry?.mounts?.length || 0} mounted
            </span>
          </div>

          <div className="mt-4 space-y-3.5">
            {telemetry?.mounts?.length ? (
              telemetry.mounts.map((m) => {
                const barTone =
                  m.status === 'down'
                    ? 'bg-[#DC2626]'
                    : m.status === 'degraded'
                      ? 'bg-[#F59E0B]'
                      : 'bg-[#16A34A]';
                return (
                  <div key={m.label}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium text-[#F8FAFC]">{m.label}</span>
                        <span className="rounded border border-[#1E293B] bg-[#080C14] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8]">
                          {m.fsType}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-semibold text-[#F8FAFC] tabular-nums">
                        {m.usedPercent.toFixed(1)}%
                      </span>
                    </div>
                    <div
                      className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#1E293B]"
                      role="progressbar"
                      aria-valuenow={Math.round(m.usedPercent)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${m.label} storage utilization`}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barTone}`}
                        style={{ width: `${Math.min(100, Math.max(2, m.usedPercent))}%` }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-[#94A3B8] tabular-nums">
                      <span>{formatBytes(m.usedBytes)} used</span>
                      <span>{formatBytes(m.availableBytes)} free</span>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-[#94A3B8]">
                No persistent storage volumes reported in this runtime.
              </p>
            )}
          </div>

          {telemetry && (
            <div className="mt-5 border-t border-[#1E293B] pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#CBD5E1]">Memory Allocation</span>
                <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                  {formatBytes(telemetry.memoryTotalBytes)} total
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                <div className="rounded-md border border-[#1E293B] bg-[#080C14]/70 px-2.5 py-2">
                  <div className="text-[10px] text-[#94A3B8]">Active</div>
                  <div className="mt-0.5 font-semibold text-[#F8FAFC]">
                    {formatBytes(telemetry.memoryUsedBytes)}
                  </div>
                </div>
                <div className="rounded-md border border-[#1E293B] bg-[#080C14]/70 px-2.5 py-2">
                  <div className="text-[10px] text-[#94A3B8]">Cached</div>
                  <div className="mt-0.5 font-semibold text-[#CBD5E1]">
                    {formatBytes(telemetry.memoryCachedBytes)}
                  </div>
                </div>
                <div className="rounded-md border border-[#1E293B] bg-[#080C14]/70 px-2.5 py-2">
                  <div className="text-[10px] text-[#94A3B8]">Free</div>
                  <div className="mt-0.5 font-semibold text-[#86EFAC]">
                    {formatBytes(telemetry.memoryAvailableBytes)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Host Profile */}
        <div className="rounded-xl border border-[#1E293B] bg-[#0F1623] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-[#22C55E]" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Host Profile</h3>
          </div>

          <dl className="mt-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <dt className="shrink-0 whitespace-nowrap text-[#94A3B8]">Environment</dt>
              <dd className="truncate text-right font-mono text-[#F8FAFC]">
                {host?.environmentLabel || 'Detecting...'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="shrink-0 whitespace-nowrap text-[#94A3B8]">OS &amp; Kernel</dt>
              <dd className="truncate text-right font-mono text-[#CBD5E1]">
                {host?.osLabel || '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="shrink-0 whitespace-nowrap text-[#94A3B8]">Compute</dt>
              <dd className="truncate text-right font-mono text-[#CBD5E1] tabular-nums">
                {host ? `${host.cpuCores} cores · ${host.arch}` : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="shrink-0 whitespace-nowrap text-[#94A3B8]">Memory Pool</dt>
              <dd className="font-mono text-[#CBD5E1] tabular-nums">
                {host ? formatBytes(host.totalMemoryBytes) : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-[#1E293B] pt-2.5">
              <dt className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[#94A3B8]">
                <Network className="h-3.5 w-3.5 text-[#38BDF8]" strokeWidth={1.75} aria-hidden="true" />
                <span>IP Privacy</span>
              </dt>
              <dd className="font-mono text-[#86EFAC]">Masked (Public Safe)</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
