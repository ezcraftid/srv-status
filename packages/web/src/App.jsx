import { useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useStatusData } from './hooks/useStatusData.js';
import { HeaderBar } from './components/HeaderBar.jsx';
import { OverviewBanner } from './components/OverviewBanner.jsx';
import { TelemetryPanel } from './components/TelemetryPanel.jsx';
import { ProjectsMatrix } from './components/ProjectsMatrix.jsx';
import { DiagnosticsRow } from './components/DiagnosticsRow.jsx';
import { ServiceDrawer } from './components/ServiceDrawer.jsx';

export default function App() {
  const {
    range,
    setRange,
    snapshot,
    series,
    loading,
    error,
    streamState,
    paused,
    togglePause,
    manualRefresh,
    nowTick,
    isStale,
  } = useStatusData();

  const [selectedServiceId, setSelectedServiceId] = useState(null);

  return (
    <div className="min-h-screen bg-[#080C14] text-[#F8FAFC]">
      <HeaderBar
        branding={snapshot?.branding}
        host={snapshot?.host}
        updatedAt={snapshot?.updatedAt}
        nowTick={nowTick}
        streamState={streamState}
        paused={paused}
        isStale={isStale}
        onTogglePause={togglePause}
        onRefresh={manualRefresh}
      />

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {error && !snapshot && (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-4 rounded-xl border border-[#991B1B] bg-[#450A0A]/40 p-5 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#F87171]" strokeWidth={1.75} aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Unable to reach LocalSrv Status backend
                </h2>
                <p className="mt-0.5 text-xs text-[#FCA5A5]">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={manualRefresh}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#991B1B] bg-[#7F1D1D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#991B1B]"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Retry Connection
            </button>
          </div>
        )}

        {loading && !snapshot ? (
          <div className="space-y-6" aria-busy="true" aria-label="Loading live telemetry">
            <div className="h-28 animate-pulse rounded-xl border border-[#1E293B] bg-[#0F1623]" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="h-96 animate-pulse rounded-xl border border-[#1E293B] bg-[#0F1623] lg:col-span-8" />
              <div className="h-96 animate-pulse rounded-xl border border-[#1E293B] bg-[#0F1623] lg:col-span-4" />
            </div>
            <div className="h-64 animate-pulse rounded-xl border border-[#1E293B] bg-[#0F1623]" />
          </div>
        ) : snapshot ? (
          <>
            <OverviewBanner
              overall={snapshot.overall}
              host={snapshot.host}
              telemetry={snapshot.telemetry}
              announcement={snapshot.branding?.announcement}
            />

            <TelemetryPanel
              telemetry={snapshot.telemetry}
              host={snapshot.host}
              series={series}
              range={range}
              onRangeChange={setRange}
              thresholds={snapshot.thresholds}
            />

            <ProjectsMatrix
              projects={snapshot.projects}
              onSelectService={setSelectedServiceId}
            />

            <DiagnosticsRow
              incidents={snapshot.incidents}
              hostEvents={snapshot.hostEvents}
              alertingEnabled={snapshot.alertingEnabled}
            />
          </>
        ) : null}
      </main>

      <footer className="mt-8 border-t border-[#1E293B] py-5">
        <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-2 px-4 text-xs text-[#64748B] sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <span>
            {snapshot?.branding?.title || 'LocalSrv Status'} · Portable Self-Hosted Linux Telemetry
          </span>
          <span className="font-mono tabular-nums">
            Telemetry every {(snapshot?.refreshIntervals?.telemetryMs || 5000) / 1000}s · Probes every{' '}
            {(snapshot?.refreshIntervals?.probeMs || 15000) / 1000}s
          </span>
        </div>
      </footer>

      <ServiceDrawer
        serviceId={selectedServiceId}
        onClose={() => setSelectedServiceId(null)}
      />
    </div>
  );
}
