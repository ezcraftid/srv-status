import {
  AlertOctagon,
  Bell,
  CheckCircle2,
  GitBranch,
  History,
  Shield,
} from 'lucide-react';
import { formatDateTime, formatDurationMs } from '../utils/format.js';

export function DiagnosticsRow({ incidents = [], hostEvents = [], alertingEnabled }) {
  return (
    <section
      aria-label="Incidents and host portability timeline"
      className="grid grid-cols-1 gap-4 lg:grid-cols-12"
    >
      {/* Left 7 cols: Public Incident Timeline */}
      <div className="rounded-xl border border-[#1E293B] bg-[#0F1623] p-4 sm:p-5 lg:col-span-7">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#F59E0B]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#F8FAFC]">Incident Timeline</h2>
          </div>
          <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
            {incidents.filter((i) => i.status === 'open').length} active
          </span>
        </div>

        {incidents.length === 0 ? (
          <div className="mt-4 flex items-center gap-3 rounded-lg border border-[#166534]/50 bg-[#052E16]/30 p-4">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#22C55E]" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-[#F8FAFC]">
                No incidents recorded
              </p>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                All monitored probes and local runtime services have operated without disruption.
              </p>
            </div>
          </div>
        ) : (
          <ol className="mt-4 space-y-2.5">
            {incidents.slice(0, 8).map((inc) => {
              const isOpen = inc.status === 'open';
              const isCritical = inc.severity === 'critical';
              return (
                <li
                  key={inc.id}
                  className="rounded-lg border border-[#1E293B] bg-[#080C14]/70 p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isOpen ? (
                        <AlertOctagon
                          className={`h-4 w-4 shrink-0 ${
                            isCritical ? 'text-[#EF4444]' : 'text-[#F59E0B]'
                          }`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-[#22C55E]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-xs font-semibold text-[#F8FAFC] sm:text-sm">
                        {inc.title}
                      </span>
                    </div>

                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${
                        isOpen
                          ? isCritical
                            ? 'border-[#991B1B] bg-[#450A0A] text-[#FCA5A5]'
                            : 'border-[#92400E] bg-[#451A03] text-[#FDE68A]'
                          : 'border-[#166534] bg-[#052E16] text-[#86EFAC]'
                      }`}
                    >
                      {isOpen ? 'Active' : `Resolved · ${formatDurationMs(inc.durationMs)}`}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#CBD5E1]">{inc.summary}</p>
                  <div className="mt-2 font-mono text-[11px] text-[#64748B] tabular-nums">
                    Started {formatDateTime(inc.startedAt)}
                    {inc.resolvedAt ? ` · Resolved ${formatDateTime(inc.resolvedAt)}` : ''}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Right 5 cols: Host Portability & Security Posture */}
      <div className="flex flex-col gap-4 lg:col-span-5">
        <div className="flex flex-1 flex-col justify-between rounded-xl border border-[#1E293B] bg-[#0F1623] p-4 sm:p-5">
          <div>
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#38BDF8]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Host Portability Log
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Automatic environment detection across cloud VPS and local Linux transitions
            </p>

            <ol className="mt-4 space-y-2.5">
              {hostEvents.length > 0 ? (
                hostEvents.slice(0, 5).map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-lg border border-[#1E293B] bg-[#080C14]/70 px-3 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#38BDF8] uppercase">
                        {ev.eventType === 'migrated' ? 'Environment Migrated' : 'Host Initialized'}
                      </span>
                      <span className="font-mono text-[10px] text-[#64748B] tabular-nums">
                        {formatDateTime(ev.ts)}
                      </span>
                    </div>
                    <p className="mt-1 text-[#CBD5E1]">{ev.summary}</p>
                  </li>
                ))
              ) : (
                <li className="text-xs text-[#94A3B8]">Awaiting first host snapshot...</li>
              )}
            </ol>
          </div>

          <div className="mt-4 rounded-lg border border-dashed border-[#1E293B] bg-[#080C14]/40 px-3 py-2 text-[11px] text-[#94A3B8]">
            Portable SQLite store active — cloning between EC2/GCP/Azure and local Linux preserves history automatically.
          </div>
        </div>

        <div className="rounded-xl border border-[#1E293B] bg-[#0F1623] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#22C55E]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#F8FAFC]">Public Safety Posture</h2>
          </div>
          <ul className="mt-3 space-y-2 text-xs text-[#CBD5E1]">
            <li className="flex items-center justify-between gap-2">
              <span className="text-[#94A3B8]">API Surface</span>
              <span className="font-mono text-[#86EFAC]">Read-Only GET / SSE</span>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span className="text-[#94A3B8]">Process / IP Redaction</span>
              <span className="font-mono text-[#86EFAC]">Enforced</span>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[#94A3B8]">
                <Bell className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Outbound Alert Webhook
              </span>
              <span
                className={`font-mono ${
                  alertingEnabled ? 'text-[#86EFAC]' : 'text-[#94A3B8]'
                }`}
              >
                {alertingEnabled ? 'Configured' : 'Standby (Optional)'}
              </span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
