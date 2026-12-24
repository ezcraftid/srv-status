import {
  Activity,
  Cloud,
  Pause,
  Play,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { formatRelativeAge } from '../utils/format.js';

export function HeaderBar({
  branding,
  host,
  updatedAt,
  nowTick,
  streamState,
  paused,
  isStale,
  onTogglePause,
  onRefresh,
}) {
  const isCloud =
    host?.provider === 'aws-ec2' ||
    host?.provider === 'gcp-gce' ||
    host?.provider === 'azure-vm';

  const streamBadge = (() => {
    if (paused) {
      return {
        dot: 'bg-[#F59E0B]',
        label: 'Paused',
        tone: 'border-[#78350F] bg-[#451A03]/60 text-[#FDE68A]',
      };
    }
    if (isStale || streamState === 'reconnecting') {
      return {
        dot: 'bg-[#F59E0B]',
        label: isStale ? 'Stale' : 'Reconnecting',
        tone: 'border-[#78350F] bg-[#451A03]/60 text-[#FDE68A]',
      };
    }
    if (streamState === 'live') {
      return {
        dot: 'bg-[#22C55E]',
        label: 'Live',
        tone: 'border-[#166534] bg-[#052E16]/70 text-[#86EFAC]',
      };
    }
    return {
      dot: 'bg-[#38BDF8]',
      label: 'Connecting',
      tone: 'border-[#075985] bg-[#0C4A6E]/50 text-[#BAE6FD]',
    };
  })();

  return (
    <header className="sticky top-0 z-30 border-b border-[#1E293B] bg-[#080C14]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1E293B] bg-[#0F1623] text-[#22C55E]"
            aria-hidden="true"
          >
            <Activity className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-semibold tracking-tight text-[#F8FAFC] sm:text-lg">
                {branding?.title || 'LocalSrv Status'}
              </h1>
              {host && (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#1E293B] bg-[#0F1623] px-2 py-0.5 font-mono text-[11px] font-medium text-[#CBD5E1]">
                  {isCloud ? (
                    <Cloud className="h-3.5 w-3.5 text-[#38BDF8]" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Server className="h-3.5 w-3.5 text-[#22C55E]" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span className="truncate max-w-[180px] sm:max-w-none">
                    {host.environmentLabel}
                  </span>
                </span>
              )}
            </div>
            <p className="hidden text-xs text-[#94A3B8] sm:block">
              {branding?.subtitle || 'Live Infrastructure Telemetry & Service Health'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="hidden items-center gap-1.5 rounded-md border border-[#1E293B] bg-[#0F1623] px-2.5 py-1.5 text-xs text-[#94A3B8] md:inline-flex"
            title="Public read-only view with privacy redaction enabled"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#22C55E]" strokeWidth={1.75} aria-hidden="true" />
            <span>Public Read-Only</span>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-xs tabular-nums ${streamBadge.tone}`}
            role="status"
            aria-live="polite"
          >
            <span className={`h-2 w-2 rounded-full ${streamBadge.dot}`} aria-hidden="true" />
            <span>{streamBadge.label}</span>
            {updatedAt && (
              <span className="hidden text-[#CBD5E1]/80 sm:inline">
                · {formatRelativeAge(updatedAt, nowTick)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onTogglePause}
            aria-pressed={paused}
            aria-label={paused ? 'Resume live updates' : 'Pause live updates'}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[#1E293B] bg-[#0F1623] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:bg-[#151E2E] hover:text-[#F8FAFC] sm:min-h-[36px] sm:min-w-[36px] sm:px-2.5"
          >
            {paused ? (
              <>
                <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden sm:inline">Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden sm:inline">Pause</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh telemetry now"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-md border border-[#1E293B] bg-[#0F1623] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:bg-[#151E2E] hover:text-[#F8FAFC] sm:min-h-[36px] sm:min-w-[36px]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
