import { useMemo, useState } from 'react';
import {
  Box,
  ChevronRight,
  Cpu,
  Globe,
  Layers,
  Lock,
  Radio,
  Search,
  Terminal,
} from 'lucide-react';
import {
  formatBytes,
  formatDateTime,
  SOURCE_LABELS,
  STATUS_META,
} from '../utils/format.js';
import { StatusPill } from './StatusPill.jsx';

const SOURCE_ICONS = {
  http: Globe,
  tcp: Radio,
  dns: Globe,
  systemd: Terminal,
  docker: Box,
  pm2: Cpu,
};

function UptimeStrip({ buckets = [], serviceName }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  return (
    <div className="relative">
      <div
        className="flex h-6 items-end gap-[2px]"
        role="img"
        aria-label={`24 hour uptime timeline for ${serviceName}`}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {buckets.map((bucket, idx) => {
          const meta = STATUS_META[bucket.status] || STATUS_META.no_data;
          return (
            <button
              key={bucket.startTs}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              onClick={(e) => {
                e.stopPropagation();
                setHoveredIdx(idx);
              }}
              aria-label={`${formatDateTime(bucket.startTs)}: ${meta.label}${
                bucket.avgLatencyMs !== null ? `, ${bucket.avgLatencyMs}ms` : ''
              }`}
              className={`h-full flex-1 min-w-[3px] cursor-pointer rounded-[2px] transition-opacity ${meta.barClass}`}
            />
          );
        })}
      </div>

      {activeBucket && (
        <div className="pointer-events-none absolute right-0 bottom-8 z-20 w-52 rounded-lg border border-[#334155] bg-[#080C14] px-2.5 py-2 text-[11px] shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[#F8FAFC]">
              {(STATUS_META[activeBucket.status] || STATUS_META.no_data).label}
            </span>
            {activeBucket.avgLatencyMs !== null && (
              <span className="font-mono text-[#CBD5E1] tabular-nums">
                {activeBucket.avgLatencyMs}ms
              </span>
            )}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-[#94A3B8] tabular-nums">
            {formatDateTime(activeBucket.startTs)}
          </div>
          <div className="mt-0.5 text-[10px] text-[#94A3B8]">
            {activeBucket.checks} check{activeBucket.checks === 1 ? '' : 's'}
          </div>
        </div>
      )}
    </div>
  );
}

export function ProjectsMatrix({ projects = [], onSelectService }) {
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [issuesOnly, setIssuesOnly] = useState(false);

  const availableSources = useMemo(() => {
    const set = new Set();
    for (const p of projects) {
      for (const s of p.services) {
        set.add(s.sourceType);
      }
    }
    return ['all', ...Array.from(set)];
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects
      .map((project) => {
        const services = project.services.filter((svc) => {
          if (sourceFilter !== 'all' && svc.sourceType !== sourceFilter) return false;
          if (issuesOnly && svc.status === 'operational') return false;
          if (q) {
            const haystack = `${project.name} ${svc.name} ${svc.sourceType} ${svc.summary} ${svc.targetLabel || ''}`.toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });
        return { ...project, services };
      })
      .filter((p) => p.services.length > 0);
  }, [projects, query, sourceFilter, issuesOnly]);

  return (
    <section aria-label="Monitored projects and services" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#22C55E]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-base font-semibold tracking-tight text-[#F8FAFC]">
              Services &amp; Applications
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Click any service row to inspect latency trends, 7-day uptime, and check logs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter services..."
              aria-label="Filter services by name or type"
              className="min-h-[36px] w-full rounded-lg border border-[#1E293B] bg-[#0F1623] py-1.5 pr-3 pl-8 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#334155]"
            />
          </div>

          <button
            type="button"
            onClick={() => setIssuesOnly((v) => !v)}
            aria-pressed={issuesOnly}
            className={`min-h-[44px] cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:min-h-[36px] ${
              issuesOnly
                ? 'border-[#92400E] bg-[#451A03] text-[#FDE68A]'
                : 'border-[#1E293B] bg-[#0F1623] text-[#CBD5E1] hover:border-[#334155]'
            }`}
          >
            Issues Only
          </button>
        </div>
      </div>

      {availableSources.length > 2 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by collector source">
          {availableSources.map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setSourceFilter(src)}
              aria-pressed={sourceFilter === src}
              className={`min-h-[40px] cursor-pointer rounded-md border px-3 py-1 font-mono text-xs transition-colors sm:min-h-[32px] sm:px-2.5 ${
                sourceFilter === src
                  ? 'border-[#166534] bg-[#052E16] text-[#86EFAC]'
                  : 'border-[#1E293B] bg-[#0F1623] text-[#94A3B8] hover:border-[#334155] hover:text-[#CBD5E1]'
              }`}
            >
              {src === 'all' ? 'All Sources' : SOURCE_LABELS[src] || src}
            </button>
          ))}
        </div>
      )}

      {filteredProjects.length === 0 ? (
        <div className="rounded-xl border border-[#1E293B] bg-[#0F1623] px-6 py-10 text-center">
          <p className="text-sm font-medium text-[#F8FAFC]">
            {issuesOnly
              ? 'No degraded or down services right now'
              : 'No services matched your current filter'}
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">
            {issuesOnly
              ? 'Every monitored endpoint and runtime service is currently operational.'
              : 'Try clearing the search query or switching back to All Sources.'}
          </p>
          {(query || sourceFilter !== 'all' || issuesOnly) && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSourceFilter('all');
                setIssuesOnly(false);
              }}
              className="mt-4 inline-flex min-h-[36px] cursor-pointer items-center rounded-md border border-[#334155] bg-[#151E2E] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] hover:bg-[#1E293B]"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredProjects.map((project) => (
            <div
              key={project.id}
              className="overflow-hidden rounded-xl border border-[#1E293B] bg-[#0F1623]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] bg-[#111927] px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-sm font-semibold text-[#F8FAFC]">{project.name}</h3>
                    <StatusPill status={project.status} />
                  </div>
                  {project.description && (
                    <p className="mt-0.5 text-xs text-[#94A3B8]">{project.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-4 font-mono text-xs text-[#94A3B8] tabular-nums">
                  <span>
                    <strong className="text-[#F8FAFC]">{project.operationalCount}</strong>/
                    {project.totalCount} up
                  </span>
                  {project.avgUptime24h !== null && (
                    <span className="text-[#86EFAC]">{project.avgUptime24h.toFixed(2)}% (24h)</span>
                  )}
                </div>
              </div>

              <div className="divide-y divide-[#1E293B]">
                {project.services.map((svc) => {
                  const Icon = SOURCE_ICONS[svc.sourceType] || Globe;
                  const sslDays = svc.meta?.sslDaysRemaining;

                  return (
                    <div
                      key={svc.id}
                      onClick={() => onSelectService(svc.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectService(svc.id);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      className="grid cursor-pointer grid-cols-1 gap-3 px-4 py-3.5 transition-colors hover:bg-[#151E2E]/70 sm:px-5 lg:grid-cols-12 lg:items-center"
                    >
                      {/* Service Identity */}
                      <div className="flex min-w-0 items-start gap-3 lg:col-span-5">
                        <div
                          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#1E293B] bg-[#080C14] text-[#94A3B8]"
                          aria-hidden="true"
                        >
                          <Icon className="h-4 w-4" strokeWidth={1.75} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium text-[#F8FAFC]">
                              {svc.name}
                            </span>
                            <span className="rounded border border-[#1E293B] bg-[#080C14] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#94A3B8]">
                              {SOURCE_LABELS[svc.sourceType] || svc.sourceType}
                            </span>
                            {typeof sslDays === 'number' && (
                              <span
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                                  sslDays <= 14
                                    ? 'border-[#92400E] bg-[#451A03] text-[#FDE68A]'
                                    : 'border-[#1E293B] bg-[#080C14] text-[#94A3B8]'
                                }`}
                              >
                                <Lock className="h-2.5 w-2.5" strokeWidth={1.75} aria-hidden="true" />
                                TLS {sslDays}d
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                            <span className="truncate">{svc.summary}</span>
                            {svc.targetLabel && (
                              <span className="hidden font-mono text-[11px] text-[#64748B] sm:inline">
                                · {svc.targetLabel}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 24h Segmented Uptime Bar */}
                      <div className="lg:col-span-4">
                        <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-[#64748B] lg:hidden">
                          <span>24h Uptime</span>
                          <span className="text-[#CBD5E1] tabular-nums">
                            {svc.uptimePercent24h !== null
                              ? `${svc.uptimePercent24h.toFixed(2)}%`
                              : '—'}
                          </span>
                        </div>
                        <UptimeStrip buckets={svc.buckets} serviceName={svc.name} />
                      </div>

                      {/* Right Metrics + Status */}
                      <div className="flex items-center justify-between gap-3 lg:col-span-3 lg:justify-end">
                        <div className="text-left font-mono text-xs tabular-nums lg:text-right">
                          {svc.latencyMs !== null && svc.latencyMs !== undefined ? (
                            <div className="font-semibold text-[#F8FAFC]">{svc.latencyMs}ms</div>
                          ) : svc.meta?.memoryBytes ? (
                            <div className="font-semibold text-[#F8FAFC]">
                              {formatBytes(svc.meta.memoryBytes, 0)}
                            </div>
                          ) : (
                            <div className="font-semibold text-[#CBD5E1]">
                              {svc.uptimePercent24h !== null
                                ? `${svc.uptimePercent24h.toFixed(1)}%`
                                : '—'}
                            </div>
                          )}
                          <div className="text-[11px] text-[#94A3B8]">
                            {svc.meta?.cpuPercent !== null && svc.meta?.cpuPercent !== undefined
                              ? `CPU ${svc.meta.cpuPercent}%`
                              : svc.uptimePercent24h !== null
                                ? `${svc.uptimePercent24h.toFixed(2)}% 24h`
                                : 'warming up'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <StatusPill status={svc.status} />
                          <ChevronRight
                            className="h-4 w-4 text-[#64748B]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
