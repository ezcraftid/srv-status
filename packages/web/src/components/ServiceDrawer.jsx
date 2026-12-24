import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Clock, X } from 'lucide-react';
import {
  formatBytes,
  formatDateTime,
  formatDurationMs,
  formatTimeShort,
  SOURCE_LABELS,
  STATUS_META,
} from '../utils/format.js';
import { StatusPill } from './StatusPill.jsx';

export function ServiceDrawer({ serviceId, onClose }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!serviceId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/services/${encodeURIComponent(serviceId)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Unable to load service detail');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelled = true;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [serviceId, onClose]);

  if (!serviceId) return null;

  const svc = detail?.service;
  const samples = detail?.history24h?.recentSamples || [];
  const latencyPoints = samples.filter((s) => typeof s.latencyMs === 'number');

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#04070D]/80 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={svc ? `${svc.name} diagnostics` : 'Service diagnostics'}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-[#1E293B] bg-[#0B111C] p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#1E293B] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-[#F8FAFC]">
                {svc?.name || 'Service Diagnostics'}
              </h2>
              {svc && <StatusPill status={svc.status} />}
            </div>
            {svc && (
              <p className="mt-1 font-mono text-xs text-[#94A3B8]">
                {SOURCE_LABELS[svc.sourceType] || svc.sourceType}
                {svc.targetLabel ? ` · ${svc.targetLabel}` : ''}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close service drawer"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#1E293B] bg-[#0F1623] text-[#CBD5E1] hover:border-[#334155] hover:text-[#F8FAFC]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {loading && (
          <div className="py-12 text-center text-xs text-[#94A3B8]">
            Loading historical telemetry...
          </div>
        )}

        {error && !loading && (
          <div className="mt-4 rounded-lg border border-[#991B1B] bg-[#450A0A]/50 p-3 text-xs text-[#FCA5A5]">
            Failed to load service diagnostics ({error}).
          </div>
        )}

        {svc && !loading && (
          <div className="mt-5 space-y-5">
            {/* Key Stats */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-3">
                <div className="text-[11px] text-[#94A3B8]">24h Uptime</div>
                <div className="mt-1 font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums">
                  {detail.history24h?.uptimePercent !== null
                    ? `${detail.history24h.uptimePercent.toFixed(2)}%`
                    : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-3">
                <div className="text-[11px] text-[#94A3B8]">7d Uptime</div>
                <div className="mt-1 font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums">
                  {detail.history7d?.uptimePercent !== null
                    ? `${detail.history7d.uptimePercent.toFixed(2)}%`
                    : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-3">
                <div className="text-[11px] text-[#94A3B8]">
                  {svc.latencyMs !== null ? 'Latency' : 'Memory'}
                </div>
                <div className="mt-1 font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums">
                  {svc.latencyMs !== null
                    ? `${svc.latencyMs}ms`
                    : svc.meta?.memoryBytes
                      ? formatBytes(svc.meta.memoryBytes, 0)
                      : '—'}
                </div>
              </div>
            </div>

            {/* Latency Trend Chart (when probe produces latency) */}
            {latencyPoints.length > 1 && (
              <div className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-3.5">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#F8FAFC]">Recent Response Latency</span>
                  <span className="font-mono text-[11px] text-[#94A3B8]">ms</span>
                </div>
                <div className="h-[150px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={latencyPoints} margin={{ top: 4, right: 20, left: -16, bottom: 0 }}>
                      <defs>
                        <linearGradient id="latFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#38BDF8" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="ts"
                        tickFormatter={(v) => formatTimeShort(v)}
                        tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'Fira Code, monospace' }}
                        minTickGap={48}
                        padding={{ left: 4, right: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'Fira Code, monospace' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#080C14',
                          borderColor: '#334155',
                          borderRadius: '8px',
                          fontSize: '11px',
                          fontFamily: 'Fira Code, monospace',
                        }}
                        labelFormatter={(v) => formatTimeShort(v)}
                        formatter={(v) => [`${v} ms`, 'Latency']}
                      />
                      <Area
                        type="monotone"
                        dataKey="latencyMs"
                        stroke="#38BDF8"
                        strokeWidth={2}
                        fill="url(#latFill)"
                        dot={false}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Metadata Details */}
            <div className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-3.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                Current Check Summary
              </h3>
              <p className="mt-1.5 text-sm text-[#F8FAFC]">{svc.summary}</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-[#1E293B] pt-3 text-xs">
                <div>
                  <dt className="text-[#94A3B8]">Last Verified</dt>
                  <dd className="mt-0.5 font-mono text-[#CBD5E1] tabular-nums">
                    {formatDateTime(svc.checkedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#94A3B8]">Checks (24h)</dt>
                  <dd className="mt-0.5 font-mono text-[#CBD5E1] tabular-nums">
                    {detail.history24h?.totalChecks || 0}
                  </dd>
                </div>
                {typeof svc.meta?.sslDaysRemaining === 'number' && (
                  <div>
                    <dt className="text-[#94A3B8]">TLS Certificate</dt>
                    <dd className="mt-0.5 font-mono text-[#CBD5E1] tabular-nums">
                      {svc.meta.sslDaysRemaining} days remaining
                    </dd>
                  </div>
                )}
                {typeof svc.meta?.restarts === 'number' && (
                  <div>
                    <dt className="text-[#94A3B8]">Restarts</dt>
                    <dd className="mt-0.5 font-mono text-[#CBD5E1] tabular-nums">
                      {svc.meta.restarts}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Related Incidents */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                Service Incident History
              </h3>
              {detail.incidents?.length ? (
                <ul className="mt-2 space-y-2">
                  {detail.incidents.map((inc) => (
                    <li
                      key={inc.id}
                      className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#F8FAFC]">{inc.title}</span>
                        <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                          {inc.status === 'resolved'
                            ? formatDurationMs(inc.durationMs)
                            : 'Ongoing'}
                        </span>
                      </div>
                      <p className="mt-1 text-[#CBD5E1]">{inc.summary}</p>
                      <div className="mt-1 flex items-center gap-1 font-mono text-[10px] text-[#64748B]">
                        <Clock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        <span>{formatDateTime(inc.startedAt)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 rounded-lg border border-[#1E293B] bg-[#0F1623] p-3 text-xs text-[#94A3B8]">
                  No incidents recorded for this service.
                </p>
              )}
            </div>

            {/* Recent Check Log */}
            {samples.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Latest Probe Log
                </h3>
                <div className="mt-2 divide-y divide-[#1E293B] rounded-lg border border-[#1E293B] bg-[#0F1623]">
                  {samples
                    .slice(-8)
                    .reverse()
                    .map((s, i) => {
                      const meta = STATUS_META[s.status] || STATUS_META.no_data;
                      return (
                        <div
                          key={`${s.ts}-${i}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dotClass}`} />
                            <span className="truncate text-[#CBD5E1]">{s.summary}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-[#64748B] tabular-nums">
                            {formatTimeShort(s.ts)}
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
