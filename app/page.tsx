'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Nav from '@/components/nav';
import { getAllReports, deleteReport } from '@/lib/db';
import { formatUrl, formatDomain, relativeTime, scoreColor, scoreTintColor } from '@/lib/utils';
import type { ScanReport } from '@/lib/types';

export default function HomePage() {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [reports, setReports] = useState<ScanReport[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let settled = false;
    const done = (r: ScanReport[] = []) => {
      if (settled) return;
      settled = true;
      setReports(r);
      setLoaded(true);
    };
    const timer = setTimeout(() => done(), 2500);
    getAllReports().then(done).catch(() => done()).finally(() => clearTimeout(timer));
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) { setError('Enter a URL to scan.'); return; }
    try {
      const full = formatUrl(trimmed);
      new URL(full); // validate
      router.push(`/scan?url=${encodeURIComponent(full)}`);
    } catch {
      setError('Enter a valid URL, e.g. https://example.com');
    }
  }

  async function handleDelete(id: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    await deleteReport(id);
    setReports((prev) => prev.filter((r) => r.id !== id));
  }

  const issueCount = (r: ScanReport) =>
    r.issues.filter((i) => i.severity !== 'passed').length;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--color-ground)' }}>
      <Nav
        right={
          <Link
            href="/settings"
            className="btn-ghost px-3.5 py-1.5 rounded-full text-[13px] font-medium"
            style={{ color: 'var(--color-ink-2)' }}
          >
            Settings
          </Link>
        }
      />

      {/* Hero */}
      <section
        className="relative w-full overflow-hidden border-b flex flex-col items-center py-20 md:py-28 px-6 gap-8"
        style={{ borderColor: 'var(--color-border)' }}
      >
        {/* Ambient glow — single soft blue light, static */}
        <div
          className="blob w-[520px] h-[520px] -top-64 left-1/2"
          style={{ transform: 'translateX(-50%)', opacity: 0.5 }}
        />

        <div className="relative flex flex-col items-center gap-3 text-center animate-in">
          <span
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1 rounded-full mb-1"
            style={{ background: 'var(--color-accent-tint)', color: 'var(--color-accent-deep)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-accent)' }} />
            Full-site health scan, in one click
          </span>
          <h1
            className="text-[36px] md:text-[46px] font-bold tracking-[-1.2px] leading-[1.08]"
            style={{ color: 'var(--color-ink)' }}
          >
            Check your website&rsquo;s
            <br />
            <span style={{ color: 'var(--color-accent)' }}>health at a glance</span>
          </h1>
          <p className="text-[15px] md:text-[16px] max-w-[480px]" style={{ color: 'var(--color-ink-2)' }}>
            Paste any URL. SiteWatch checks SEO, performance, accessibility, broken links, and more &mdash; then hands you a clear, actionable report.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="relative w-full max-w-[560px] animate-in" style={{ animationDelay: '80ms' }}>
          <div className="flex gap-2">
            <div
              className="search-field flex-1 flex items-center gap-2 px-4 rounded-[14px] border transition-all duration-150"
              style={{
                background: 'var(--color-surface)',
                borderColor: error ? 'var(--color-crit)' : 'var(--color-border-2)',
                boxShadow: 'var(--shadow)',
              }}
            >
              <svg width="15" height="15" viewBox="0 0 14 14" fill="none" style={{ color: 'var(--color-accent)', flexShrink: 0 }}>
                <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.5"/>
                <path d="M1 7h12M7 1c-1.5 2-2 3.8-2 6s.5 4 2 6M7 1c1.5 2 2 3.8 2 6s-.5 4-2 6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/>
              </svg>
              <input
                type="text"
                value={url}
                onChange={(e) => { setUrl(e.target.value); setError(''); }}
                placeholder="https://example.com"
                autoFocus
                className="flex-1 h-[48px] bg-transparent text-[14.5px] font-mono"
                style={{ color: 'var(--color-ink)', fontFamily: 'var(--font-mono)', outline: 'none' }}
                aria-label="Website URL"
              />
            </div>
            <button
              type="submit"
              className="btn-primary h-[48px] px-6 rounded-[14px] text-[14px] font-semibold flex items-center gap-2 shrink-0"
            >
              Scan
              <svg width="13" height="13" viewBox="0 0 12 12" fill="none">
                <path d="M2 6h8M6 2l4 4-4 4" stroke="white" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          </div>
          {error && (
            <p className="mt-2 text-[12.5px] animate-in" style={{ color: 'var(--color-crit)' }}>{error}</p>
          )}
        </form>

        <div className="relative flex flex-wrap justify-center gap-x-6 gap-y-2 animate-in" style={{ animationDelay: '140ms' }}>
          {['Performance', 'SEO', 'Accessibility', 'Broken links', 'Console errors'].map((tag) => (
            <span key={tag} className="flex items-center gap-1.5 text-[12.5px]" style={{ color: 'var(--color-ink-3)' }}>
              <span className="w-1 h-1 rounded-full" style={{ background: 'var(--color-accent)' }} />
              {tag}
            </span>
          ))}
        </div>
      </section>

      {/* Recent scans */}
      <section className="flex-1 px-6 py-10 w-full max-w-[1200px] mx-auto">
        <p
          className="text-[11px] font-bold uppercase tracking-[.08em] mb-4"
          style={{ color: 'var(--color-ink-3)' }}
        >
          Recent Scans
        </p>

        {!loaded ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(3)].map((_, i) => (
              <div
                key={i}
                className="skeleton rounded-[16px] border h-[100px]"
                style={{ borderColor: 'var(--color-border)' }}
              />
            ))}
          </div>
        ) : reports.length === 0 ? (
          <div className="flex flex-col gap-6">
            <div
              className="flex flex-col items-center justify-center gap-4 rounded-[20px] border-2 border-dashed py-16 text-center animate-in"
              style={{ borderColor: 'var(--color-border-2)', background: 'var(--color-sunken)' }}
            >
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center"
                style={{ background: 'var(--color-surface)', boxShadow: 'var(--shadow-sm)' }}
              >
                <svg width="26" height="26" viewBox="0 0 36 36" fill="none" style={{ color: 'var(--color-accent)' }}>
                  <circle cx="18" cy="18" r="14" stroke="currentColor" strokeWidth="1.5"/>
                  <circle cx="18" cy="18" r="7" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2"/>
                  <path d="M18 6v3M18 27v3M6 18h3M27 18h3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              </div>
              <div>
                <p className="text-[15.5px] font-semibold" style={{ color: 'var(--color-ink)' }}>No scans yet</p>
                <p className="text-[13.5px] mt-1" style={{ color: 'var(--color-ink-3)' }}>
                  Paste a URL above and press Scan to generate a scanner-backed report.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {reports.map((report, i) => (
              <Link
                key={report.id}
                href={`/report/${report.id}`}
                className="card-interactive group block rounded-[16px] border p-4 animate-in"
                style={{
                  background: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  boxShadow: 'var(--shadow-sm)',
                  textDecoration: 'none',
                  animationDelay: `${i * 40}ms`,
                }}
              >
                <div className="flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <p
                      className="text-[14.5px] font-semibold truncate"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {report.domain}
                    </p>
                    <p
                      className="text-[12px] mt-0.5 font-mono truncate"
                      style={{ color: 'var(--color-ink-3)', fontFamily: 'var(--font-mono)' }}
                    >
                      {formatDomain(report.url)}
                    </p>
                  </div>
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 transition-transform duration-200 group-hover:scale-110"
                    style={{
                      background: scoreTintColor(report.scores.overall),
                      color: scoreColor(report.scores.overall),
                    }}
                  >
                    {report.scores.overall ?? '—'}
                  </div>
                </div>

                <div className="flex items-center gap-4 mt-3">
                  <span className="text-[12px]" style={{ color: 'var(--color-ink-3)' }}>
                    {relativeTime(report.createdAt)}
                  </span>
                  <span className="text-[12px]" style={{ color: 'var(--color-ink-3)' }}>
                    {issueCount(report)} issue{issueCount(report) !== 1 ? 's' : ''}
                  </span>
                  <span className="text-[12px]" style={{ color: 'var(--color-ink-3)' }}>
                    {report.meta.pagesScanned} pages
                  </span>
                  <button
                    onClick={(e) => handleDelete(report.id, e)}
                    className="ml-auto text-[11px] opacity-0 group-hover:opacity-100 transition-opacity px-2 py-0.5 rounded-full"
                    style={{ color: 'var(--color-crit)', background: 'var(--color-crit-tint)' }}
                    aria-label="Delete scan"
                  >
                    Delete
                  </button>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
