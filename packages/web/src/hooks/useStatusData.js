import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_LIVE_POINTS = 120;

export function useStatusData() {
  const [range, setRange] = useState('15m');
  const [snapshot, setSnapshot] = useState(null);
  const [series, setSeries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [streamState, setStreamState] = useState('connecting'); // connecting | live | paused | reconnecting
  const [paused, setPaused] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const rangeRef = useRef(range);
  const pausedRef = useRef(paused);

  useEffect(() => {
    rangeRef.current = range;
  }, [range]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const fetchOverview = useCallback(async (selectedRange) => {
    try {
      const res = await fetch(`/api/overview?range=${encodeURIComponent(selectedRange)}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new Error(`Status server returned HTTP ${res.status}`);
      }
      const data = await res.json();
      setSnapshot(data);
      setSeries(data.series?.points || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Unable to load status telemetry');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSeriesOnly = useCallback(async (selectedRange) => {
    try {
      const res = await fetch(`/api/telemetry?range=${encodeURIComponent(selectedRange)}`);
      if (!res.ok) return;
      const data = await res.json();
      setSeries(data.points || []);
    } catch {
      // Keep previous series on transient fetch error
    }
  }, []);

  // Initial load + range switching
  useEffect(() => {
    if (!snapshot) {
      fetchOverview(range);
    } else {
      fetchSeriesOnly(range);
    }
  }, [range]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live relative-time ticker (pauses when tab hidden)
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        setNowTick(Date.now());
      }
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // SSE subscription with visibility-aware pause & clean cleanup
  useEffect(() => {
    if (paused) {
      setStreamState('paused');
      return undefined;
    }

    let source = null;
    let closed = false;

    const connect = () => {
      if (closed || document.visibilityState === 'hidden') return;
      setStreamState((prev) => (prev === 'live' ? 'live' : 'connecting'));

      source = new EventSource('/api/stream');

      source.addEventListener('snapshot', (event) => {
        if (pausedRef.current) return;
        try {
          const next = JSON.parse(event.data);
          setSnapshot(next);
          setError(null);
          setLoading(false);
          setStreamState('live');

          if (next.telemetry && rangeRef.current === '15m') {
            const point = {
              ts: next.telemetry.ts,
              cpuPercent: next.telemetry.cpuPercent,
              load1: next.telemetry.loadAvg?.[0] ?? 0,
              load5: next.telemetry.loadAvg?.[1] ?? 0,
              load15: next.telemetry.loadAvg?.[2] ?? 0,
              memoryPercent: next.telemetry.memoryPercent,
              memoryUsedBytes: next.telemetry.memoryUsedBytes,
              memoryTotalBytes: next.telemetry.memoryTotalBytes,
              swapPercent: next.telemetry.swapPercent,
              diskMaxPercent: next.telemetry.diskMaxPercent,
              networkRxBps: next.telemetry.networkRxBps,
              networkTxBps: next.telemetry.networkTxBps,
              temperatureC: next.telemetry.temperatureC,
            };
            setSeries((prev) => {
              if (prev.length && prev[prev.length - 1].ts === point.ts) {
                return prev;
              }
              const merged = [...prev, point];
              return merged.length > MAX_LIVE_POINTS
                ? merged.slice(merged.length - MAX_LIVE_POINTS)
                : merged;
            });
          }
        } catch {
          // Ignore malformed SSE frame
        }
      });

      source.onerror = () => {
        setStreamState('reconnecting');
      };
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (source) {
          source.close();
          source = null;
        }
      } else if (!pausedRef.current && !source) {
        fetchOverview(rangeRef.current);
        connect();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    connect();

    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (source) {
        source.close();
      }
    };
  }, [paused, fetchOverview]);

  const manualRefresh = useCallback(() => {
    fetchOverview(rangeRef.current);
  }, [fetchOverview]);

  const togglePause = useCallback(() => {
    setPaused((p) => !p);
  }, []);

  const isStale =
    Boolean(snapshot?.updatedAt) &&
    !paused &&
    nowTick - snapshot.updatedAt >
      Math.max(20000, (snapshot.refreshIntervals?.telemetryMs || 5000) * 3.5);

  return {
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
  };
}
