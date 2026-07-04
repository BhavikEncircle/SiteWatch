'use client';

import { useEffect, useRef, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Nav from '@/components/nav';
import { saveReport } from '@/lib/db';
import { formatDomain } from '@/lib/utils';
import { loadSettings } from '@/lib/settings';
import { SCAN_STAGES } from '@/lib/types';
import type { ScanStage, ScanProgressEvent } from '@/lib/types';

function ScanContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const url = searchParams.get('url') ?? '';
  const domain = formatDomain(url);

  const [stages, setStages] = useState<ScanStage[]>(SCAN_STAGES);
  const [currentDetail, setCurrentDetail] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const startRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const completedCount = stages.filter((s) => s.status === 'done').length;
  const progress = Math.round((completedCount / stages.length) * 100);

  // Elapsed timer
  useEffect(() => {
    startRef.current = Date.now();
    const id = setInterval(() => {
      if (startRef.current !== null) {
        setElapsed(Math.floor((Date.now() - startRef.current) / 1000));
      }
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Run scan
  useEffect(() => {
    if (!url) { router.replace('/'); return; }
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    (async () => {
      try {
        const settings = loadSettings();
        const res = await fetch('/api/scan', {
          method: 'POST',
          signal: ctrl.signal,
          headers: {
            'content-type': 'application/json',
            accept: 'text/event-stream',
          },
          body: JSON.stringify({
            url,
            options: {
              maxPages: settings.maxPages,
              scanDepth: settings.scanDepth,
              emulateMobile: settings.emulateMobile,
              emulateDesktop: settings.emulateDesktop,
              enableAi: settings.enableAi,
              aiProvider: settings.aiProvider,
              apiKey: settings.apiKey,
            },
          }),
        });
        if (!res.ok || !res.body) {
          const payload = await res.json().catch(() => null) as { error?: string } | null;
          throw new Error(payload?.error ?? 'Scan request failed.');
        }

        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });

          const parts = buf.split('\n\n');
          buf = parts.pop() ?? '';

          for (const chunk of parts) {
            const line = chunk.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            let event: ScanProgressEvent;
            try { event = JSON.parse(line.slice(6)); } catch { continue; }

            if (event.type === 'stage' && event.stageId) {
              setStages((prev) =>
                prev.map((s) => s.id === event.stageId ? { ...s, status: event.status ?? s.status } : s)
              );
              if (event.detail) {
                setCurrentDetail(event.detail);
                setLog((prev) => [event.detail!, ...prev].slice(0, 20));
              }
            }

            if (event.type === 'complete' && event.report) {
              await saveReport(event.report);
              router.push(`/report/${event.report.id}`);
              return;
            }

            if (event.type === 'error') {
              setStages((prev) => prev.map((stage) =>
                stage.status === 'active' ? { ...stage, status: 'error' } : stage));
              setError(event.error ?? 'An unknown error occurred.');
              return;
            }
          }
        }
      } catch (e) {
        if ((e as Error).name !== 'AbortError') {
          setStages((prev) => prev.map((stage) =>
            stage.status === 'active' ? { ...stage, status: 'error' } : stage));
          setError((e as Error).message || 'Failed to connect to the scan API.');
        }
      }
    })();

    return () => ctrl.abort();
  }, [url, router]);

  const formatElapsed = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  if (!url) return null;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--color-ground)' }}>
      <Nav
        right={
          <button
            onClick={() => { abortRef.current?.abort(); router.push('/'); }}
            className="px-3 py-1.5 rounded text-[13px] font-medium"
            style={{ color: 'var(--color-crit)', background: 'var(--color-crit-tint)' }}
          >
            Cancel
          </button>
        }
      />

      <main className="flex-1 w-full max-w-[560px] mx-auto px-6 py-10 flex flex-col gap-6">

        {/* Header card */}
        <div
          className="rounded-[14px] border p-5"
          style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', boxShadow: 'var(--shadow-sm)' }}
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <p className="text-[15px] font-semibold" style={{ color: 'var(--color-ink)' }}>{domain}</p>
              <p className="text-[12.5px] mt-0.5 font-mono" style={{ color: 'var(--color-ink-3)', fontFamily: 'var(--font-mono)' }}>
                {url.length > 50 ? url.slice(0, 50) + '…' : url}
              </p>
            </div>
            <span
              className="text-[13px] font-mono tabular shrink-0 mt-0.5"
              style={{ color: 'var(--color-ink-3)', fontFamily: 'var(--font-mono)' }}
            >
              {formatElapsed(elapsed)}
            </span>
          </div>

          {/* Progress bar */}
          <div className="flex items-center gap-3">
            <div
              className="flex-1 h-[4px] rounded-full overflow-hidden"
              style={{ background: 'var(--color-sunken)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${progress}%`, background: 'var(--color-accent)' }}
              />
            </div>
            <span
              className="text-[12px] font-semibold tabular w-8 text-right shrink-0"
              style={{ color: 'var(--color-accent)', fontVariantNumeric: 'tabular-nums' }}
            >
              {progress}%
            </span>
          </div>

          {currentDetail && (
            <p className="text-[12px] mt-2" style={{ color: 'var(--color-ink-3)' }}>
              {currentDetail}
            </p>
          )}
        </div>

        {/* Stage list */}
        <div
          className="rounded-[14px] border overflow-hidden"
          style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', boxShadow: 'var(--shadow-sm)' }}
        >
          {stages.map((stage, i) => {
            const isDone = stage.status === 'done';
            const isActive = stage.status === 'active';
            const isError = stage.status === 'error';
            const isPending = stage.status === 'pending';

            return (
              <div
                key={stage.id}
                className="flex items-center gap-3 px-4 py-2.5"
                style={{
                  background: isActive ? 'var(--color-accent-tint)' : 'transparent',
                  opacity: isPending ? 0.38 : 1,
                  borderBottom: i < stages.length - 1 ? `1px solid var(--color-border)` : 'none',
                }}
              >
                {/* Icon */}
                <div
                  className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                  style={{
                    background: isDone
                      ? 'var(--color-pass-tint)'
                      : isActive
                      ? 'var(--color-accent)'
                      : isError
                      ? 'var(--color-crit-tint)'
                      : 'var(--color-sunken)',
                    color: isDone
                      ? 'var(--color-pass)'
                      : isActive
                      ? '#fff'
                      : isError
                      ? 'var(--color-crit)'
                      : 'var(--color-ink-3)',
                  }}
                >
                  {isDone ? '✓' : isActive ? '●' : isError ? '!' : '○'}
                </div>

                {/* Label */}
                <span
                  className="flex-1 text-[13.5px]"
                  style={{ color: isActive ? 'var(--color-accent-deep)' : 'var(--color-ink-2)', fontWeight: isActive ? 500 : 400 }}
                >
                  {stage.label}
                </span>

                {/* Status chip */}
                {!isPending && (
                  <span
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      background: isDone ? 'var(--color-pass-tint)' : isError ? 'var(--color-crit-tint)' : 'var(--color-accent-tint)',
                      color: isDone ? 'var(--color-pass)' : isError ? 'var(--color-crit)' : 'var(--color-accent)',
                    }}
                  >
                    {isDone ? 'Done' : isError ? 'Failed' : 'Running…'}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Error state */}
        {error && (
          <div
            className="rounded-[10px] border p-4 text-[13.5px]"
            style={{ background: 'var(--color-crit-tint)', borderColor: 'var(--color-crit)', color: 'var(--color-crit)' }}
          >
            <strong>Scan failed:</strong> {error}
          </div>
        )}

        {/* Log toggle */}
        {log.length > 0 && (
          <div>
            <button
              onClick={() => setShowLog((v) => !v)}
              className="text-[12.5px] font-medium"
              style={{ color: 'var(--color-ink-3)' }}
            >
              {showLog ? '▲ Hide' : '▼ Show'} details
            </button>
            {showLog && (
              <div
                className="mt-2 rounded-[10px] border p-3 flex flex-col gap-1.5 font-mono text-[12px]"
                style={{
                  background: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--color-ink-3)',
                }}
              >
                {log.map((line, i) => (
                  <span key={i}>{line}</span>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default function ScanPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--color-ground)' }}>
        <span style={{ color: 'var(--color-ink-3)' }}>Loading…</span>
      </div>
    }>
      <ScanContent />
    </Suspense>
  );
}
