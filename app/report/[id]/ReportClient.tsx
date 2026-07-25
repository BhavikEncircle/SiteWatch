'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, Cell, Tooltip,
} from 'recharts';
import Nav from '@/components/nav';
import { getReport } from '@/lib/db';
import { loadSettings } from '@/lib/settings';
import { exportJson, exportPdf, exportRtf, exportWord } from '@/lib/export';
import {
  scoreColor, scoreTintColor, scoreGrade, scoreLabel,
  severityColor, severityTintColor,
  relativeTime, formatDomain, formatDuration,
  scoreSvgPath,
} from '@/lib/utils';
import type { CategoryScores, ScanReport, Issue, IssueGroup, Score, Severity, AppSettings } from '@/lib/types';

const EXPORT_OPTIONS: Array<{ value: AppSettings['exportFormat']; label: string }> = [
  { value: 'pdf',  label: 'PDF' },
  { value: 'word', label: 'Word (.doc)' },
  { value: 'rtf',  label: 'RTF' },
  { value: 'json', label: 'JSON' },
];

function orderExportOptions(preferred: AppSettings['exportFormat']) {
  const preferredOption = EXPORT_OPTIONS.find((option) => option.value === preferred);
  if (!preferredOption) return EXPORT_OPTIONS;
  return [preferredOption, ...EXPORT_OPTIONS.filter((option) => option.value !== preferred)];
}

function runExport(format: AppSettings['exportFormat'], report: ScanReport, domain: string) {
  const { includeAiInExport } = loadSettings();
  if (format === 'json') exportJson(report, domain, includeAiInExport);
  else if (format === 'pdf') exportPdf(report, domain, includeAiInExport);
  else if (format === 'word') exportWord(report, domain, includeAiInExport);
  else if (format === 'rtf') exportRtf(report, domain, includeAiInExport);
}

// ── Score Ring SVG ────────────────────────────────────────────────────────
function ScoreRing({ score, size = 80 }: { score: Score; size?: number }) {
  const r = (size / 2) * 0.8;
  const { dasharray, dashoffset } = scoreSvgPath(score, r);
  const cx = size / 2;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ transform: 'rotate(-90deg)' }}
      >
        <circle cx={cx} cy={cx} r={r} fill="none" stroke={scoreTintColor(score)} strokeWidth={size * 0.1} />
        <circle
          cx={cx} cy={cx} r={r}
          fill="none"
          stroke={scoreColor(score)}
          strokeWidth={size * 0.1}
          strokeDasharray={dasharray}
          strokeDashoffset={dashoffset}
          strokeLinecap="round"
        />
      </svg>
      <div
        className="absolute inset-0 flex flex-col items-center justify-center"
        style={{ pointerEvents: 'none' }}
      >
        <span
          className="font-extrabold leading-none tabular"
          style={{ fontSize: size * 0.24, color: scoreColor(score), fontVariantNumeric: 'tabular-nums' }}
        >
          {score ?? '—'}
        </span>
        <span className="text-[9px] font-medium mt-0.5" style={{ color: 'var(--color-ink-3)' }}>
          / 100
        </span>
      </div>
    </div>
  );
}

// ── Score Card ────────────────────────────────────────────────────────────
function ScoreCard({ label, score, href }: { label: string; score: Score; href: string }) {
  return (
    <a
      href={href}
      className="card-interactive flex flex-col gap-2 rounded-[20px] border p-4 no-underline"
      style={{
        background: 'var(--color-surface)',
        borderColor: 'var(--color-border)',
        boxShadow: 'var(--shadow-sm)',
        textDecoration: 'none',
      }}
    >
      <p className="text-[11px] font-bold uppercase tracking-[.05em]" style={{ color: 'var(--color-ink-3)' }}>
        {label}
      </p>
      <p
        className="text-[27px] font-extrabold leading-none tabular"
        style={{ color: scoreColor(score), fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-display)' }}
      >
        {score ?? '—'}
      </p>
      <div className="h-[5px] rounded-full overflow-hidden" style={{ background: 'var(--color-sunken)' }}>
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${score ?? 0}%`, background: scoreColor(score) }}
        />
      </div>
    </a>
  );
}

function scoreItems(scores: CategoryScores) {
  return [
    { label: 'Performance', score: scores.performance },
    { label: 'SEO', score: scores.seo },
    { label: 'Accessibility', score: scores.accessibility },
    { label: 'Best Practices', score: scores.bestPractices },
  ];
}

// ── Issue Row ─────────────────────────────────────────────────────────────
function IssueRow({ issue }: { issue: Issue }) {
  const [open, setOpen] = useState(false);
  const hasScreenshot = issue.visualEvidence?.some((evidence) => evidence.dataUrl) ?? false;
  return (
    <div style={{ borderBottom: '1px solid var(--color-border)' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="row-hover w-full flex items-center gap-3 px-4 py-3 text-left"
        style={{ background: open ? 'var(--color-sunken)' : 'transparent' }}
      >
        {/* Severity stripe */}
        <div
          className="w-[3px] h-7 rounded-full shrink-0"
          style={{ background: severityColor(issue.severity) }}
        />
        {/* Badge */}
        <span
          className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 capitalize"
          style={{ background: severityTintColor(issue.severity), color: severityColor(issue.severity) }}
        >
          {issue.severity}
        </span>
        {issue.viewports && issue.viewports.length > 0 && (
          <span
            className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 capitalize"
            style={{ background: 'var(--color-accent-tint)', color: 'var(--color-accent)' }}
          >
            {issue.viewports.length > 1 ? 'Desktop + Mobile' : issue.viewports[0]}
          </span>
        )}
        {hasScreenshot && (
          <span
            className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
            style={{ background: 'var(--color-warn-tint)', color: 'var(--color-warn)' }}
          >
            📷 Screenshot
          </span>
        )}
        {/* Content */}
        <div className="flex-1 min-w-0">
          <p className="text-[13.5px] font-medium truncate" style={{ color: 'var(--color-ink)' }}>
            {issue.title}
          </p>
          <p
            className="text-[12px] font-mono mt-0.5 truncate"
            style={{ color: 'var(--color-ink-3)', fontFamily: 'var(--font-mono)' }}
          >
            {issue.page} · {issue.category}
          </p>
        </div>
        {/* Expand indicator */}
        <div
          className="w-5 h-5 rounded flex items-center justify-center text-[10px] shrink-0 transition-transform"
          style={{
            background: 'var(--color-sunken)',
            color: 'var(--color-ink-3)',
            transform: open ? 'rotate(90deg)' : 'none',
          }}
        >
          ›
        </div>
      </button>

      {open && (
        <div
          className="px-5 pb-4 pt-2 flex flex-col gap-3"
          style={{ background: 'var(--color-sunken)' }}
        >
          <p className="text-[13.5px]" style={{ color: 'var(--color-ink-2)' }}>
            {issue.description}
          </p>
          {issue.element && (
            <div
              className="rounded-[10px] px-3 py-2 text-[12.5px] font-mono"
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-ink-2)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {issue.element}
            </div>
          )}
          {issue.howToFix && (
            <div
              className="rounded-[10px] px-3 py-2 border-l-[3px]"
              style={{
                background: 'var(--color-accent-tint)',
                borderColor: 'var(--color-accent)',
              }}
            >
              <p className="text-[11px] font-bold uppercase tracking-[.05em] mb-1" style={{ color: 'var(--color-accent)' }}>
                How to fix
              </p>
              <p className="text-[13px]" style={{ color: 'var(--color-accent-deep)' }}>
                {issue.howToFix}
              </p>
            </div>
          )}
          {[
            ['Why this matters', issue.whyThisMatters],
            ['Current impact', issue.currentImpact],
            ['Who is affected', issue.whoIsAffected],
            ['Estimated effort', issue.estimatedEffort],
            ['Difficulty', issue.difficulty],
            ['Expected improvement', issue.expectedImprovement],
          ].some(([, value]) => Boolean(value)) && (
            <div className="grid sm:grid-cols-2 gap-2">
              {[
                ['Why this matters', issue.whyThisMatters],
                ['Current impact', issue.currentImpact],
                ['Who is affected', issue.whoIsAffected],
                ['Estimated effort', issue.estimatedEffort],
                ['Difficulty', issue.difficulty],
                ['Expected improvement', issue.expectedImprovement],
              ].filter(([, value]) => Boolean(value)).map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-[10px] px-3 py-2"
                  style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
                >
                  <p className="text-[10px] font-bold uppercase tracking-[.05em]" style={{ color: 'var(--color-ink-3)' }}>
                    {label}
                  </p>
                  <p className="text-[12.5px] mt-1" style={{ color: 'var(--color-ink-2)' }}>
                    {value}
                  </p>
                </div>
              ))}
            </div>
          )}
          {issue.visualEvidence && issue.visualEvidence.length > 0 && (
            <div
              className="rounded-[10px] px-3 py-2"
              style={hasScreenshot
                ? { background: 'var(--color-surface)', border: '1px solid var(--color-warn)', borderLeft: '3px solid var(--color-warn)' }
                : { background: 'var(--color-surface)', border: '1px dashed var(--color-border-2)' }}
            >
              <p className="text-[11px] font-bold uppercase tracking-[.05em] mb-1" style={{ color: hasScreenshot ? 'var(--color-warn)' : 'var(--color-ink-3)' }}>
                {hasScreenshot ? '📷 Screenshot evidence' : 'Evidence'}
              </p>
              {issue.visualEvidence.map((evidence) => (
                <div key={`${evidence.type}-${evidence.label}`} className="mb-2 last:mb-0">
                  <p className="text-[12.5px]" style={{ color: 'var(--color-ink-2)' }}>
                    {evidence.label}
                    {evidence.selector ? ` · ${evidence.selector}` : ''}
                    {evidence.url ? ` · ${evidence.url}` : ''}
                    {evidence.description ? ` · ${evidence.description}` : ''}
                  </p>
                  {evidence.dataUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={evidence.dataUrl}
                      alt={evidence.label}
                      className="mt-2 rounded-[10px] max-w-full h-auto"
                      style={{ border: '1px solid var(--color-border-2)', maxHeight: 320 }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Issue Group Card ─────────────────────────────────────────────────────
function IssueGroupCard({ group, allIssues }: { group: IssueGroup; allIssues: Issue[] }) {
  const [open, setOpen] = useState(false);
  const memberIssues = group.issueIds
    .map((id) => allIssues.find((issue) => issue.id === id))
    .filter((issue): issue is Issue => Boolean(issue));
  if (memberIssues.length < 2) return null;

  return (
    <div style={{ borderBottom: '1px solid var(--color-border)' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="row-hover w-full flex items-center gap-3 px-4 py-3 text-left"
        style={{ background: open ? 'var(--color-sunken)' : 'transparent' }}
      >
        <div
          className="w-[3px] h-7 rounded-full shrink-0"
          style={{ background: severityColor(group.severity) }}
        />
        <span
          className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
          style={{ background: 'var(--color-accent)', color: '#fff' }}
        >
          AI-grouped
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[13.5px] font-medium truncate" style={{ color: 'var(--color-ink)' }}>
            {group.rootCause}
          </p>
          <p className="text-[12px] mt-0.5 truncate" style={{ color: 'var(--color-ink-3)' }}>
            {memberIssues.length} related issues
          </p>
        </div>
        <div
          className="w-5 h-5 rounded flex items-center justify-center text-[10px] shrink-0 transition-transform"
          style={{
            background: 'var(--color-sunken)',
            color: 'var(--color-ink-3)',
            transform: open ? 'rotate(90deg)' : 'none',
          }}
        >
          ›
        </div>
      </button>

      {open && (
        <div style={{ background: 'var(--color-sunken)' }}>
          <p className="px-5 pt-2 pb-3 text-[13px]" style={{ color: 'var(--color-ink-2)' }}>
            {group.explanation}
          </p>
          <div style={{ borderTop: '1px solid var(--color-border)' }}>
            {memberIssues.map((issue) => <IssueRow key={issue.id} issue={issue} />)}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sidebar link ──────────────────────────────────────────────────────────
const SIDEBAR_SECTIONS = [
  { id: 'overview',        label: 'Overview' },
  { id: 'scores',          label: 'Score Cards' },
  { id: 'issue-summary',   label: 'Issue Summary' },
  { id: 'issues',          label: 'All Issues' },
  { id: 'ai-summary',      label: 'Scan Summary' },
  { id: 'recommendations', label: 'Recommendations' },
  { id: 'pages',           label: 'Pages Crawled' },
];

const subscribeToClient = () => () => undefined;

// ── Page ──────────────────────────────────────────────────────────────────
export default function ReportClient({ id }: { id: string }) {
  const router = useRouter();
  const [report, setReport] = useState<ScanReport | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [activeSection, setActiveSection] = useState('overview');
  const [filter, setFilter] = useState<Severity | 'all'>('all');
  const [exportOpen, setExportOpen] = useState(false);
  const mounted = useSyncExternalStore(subscribeToClient, () => true, () => false);
  const mainRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (!exportMenuRef.current?.contains(e.target as Node)) setExportOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [exportOpen]);

  useEffect(() => {
    let settled = false;
    const timer = setTimeout(() => { if (!settled) { settled = true; setNotFound(true); } }, 3500);
    getReport(id).then((r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (r) setReport(r);
      else setNotFound(true);
    }).catch(() => { if (!settled) { settled = true; clearTimeout(timer); setNotFound(true); } });
  }, [id]);

  // Scroll-spy
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        }
      },
      { rootMargin: '-20% 0px -60% 0px' }
    );
    SIDEBAR_SECTIONS.forEach(({ id: sid }) => {
      const el = document.getElementById(sid);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [report]);

  if (notFound) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ background: 'var(--color-ground)' }}>
        <p className="text-[15px]" style={{ color: 'var(--color-ink-2)' }}>Report not found.</p>
        <Link href="/" className="link-underline text-[13.5px] font-medium" style={{ color: 'var(--color-accent)' }}>
          ← Back home
        </Link>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="min-h-screen flex flex-col" style={{ background: 'var(--color-ground)' }}>
        <Nav backHref="/" />
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div
              className="w-8 h-8 rounded-full border-2 border-t-transparent animate-spin"
              style={{ borderColor: 'var(--color-accent)' }}
            />
            <span style={{ color: 'var(--color-ink-3)', fontSize: 13 }}>Loading report…</span>
          </div>
        </div>
      </div>
    );
  }

  const domain = formatDomain(report.url);
  const critCount = report.issues.filter((i) => i.severity === 'critical').length;
  const warnCount = report.issues.filter((i) => i.severity === 'warning').length;
  const passCount = report.issues.filter((i) => i.severity === 'passed').length;
  const filteredIssues = filter === 'all' ? report.issues : report.issues.filter((i) => i.severity === filter);
  const visibleIssueGroups = (report.issueGroups ?? []).filter((g) => filter === 'all' || g.severity === filter);
  const groupedIssueIds = new Set(visibleIssueGroups.flatMap((g) => g.issueIds));
  const ungroupedFilteredIssues = filteredIssues.filter((i) => !groupedIssueIds.has(i.id));
  const scoreGroups = [
    { label: 'Desktop', scores: report.scores.desktop },
    { label: 'Mobile', scores: report.scores.mobile },
  ];
  const barData = scoreGroups.flatMap((group) =>
    scoreItems(group.scores).map((item) => ({
      name: `${group.label} ${item.label}`,
      score: item.score,
    }))
  );
  const radarData = scoreItems(report.scores.desktop).map((item) => ({
    subject: item.label,
    Desktop: item.score,
    Mobile: scoreItems(report.scores.mobile).find((mobileItem) => mobileItem.label === item.label)?.score ?? null,
  }));

  return (
    <div className="flex flex-col min-h-screen" style={{ background: 'var(--color-ground)' }}>
      {/* Top Nav */}
      <Nav
        backHref="/"
        right={
          <div className="flex items-center gap-2">
            <div className="relative" ref={exportMenuRef}>
              <button
                onClick={() => setExportOpen((v) => !v)}
                className="btn-ghost px-3.5 py-1.5 rounded-full text-[13px] font-medium border"
                style={{
                  color: 'var(--color-ink-2)',
                  borderColor: 'var(--color-border-2)',
                  background: 'var(--color-surface)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                Export ↓
              </button>
              {exportOpen && (
                <div
                  className="menu-in absolute right-0 top-full mt-2 w-40 rounded-[12px] border py-1.5 z-50"
                  style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', boxShadow: 'var(--shadow-lg)' }}
                >
                  {orderExportOptions(loadSettings().exportFormat).map((option) => (
                    <button
                      key={option.value}
                      onClick={() => { runExport(option.value, report, domain); setExportOpen(false); }}
                      className="row-hover w-full text-left px-3.5 py-1.5 text-[13px]"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={() => router.push(`/scan?url=${encodeURIComponent(report.url)}`)}
              className="btn-primary px-4 py-1.5 rounded-full text-[13px] font-semibold"
            >
              Scan again
            </button>
          </div>
        }
      />

      {/* Sub-topbar: breadcrumb */}
      <div
        className="border-b px-6 h-[46px] flex items-center gap-2"
        style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
      >
        <Link href="/" className="link-underline text-[13px]" style={{ color: 'var(--color-ink-3)', textDecoration: 'none' }}>
          Scans
        </Link>
        <span style={{ color: 'var(--color-border-2)' }}>›</span>
        <span className="text-[13px] font-medium" style={{ color: 'var(--color-ink)' }}>{domain}</span>
        <span style={{ color: 'var(--color-border-2)' }}>›</span>
        <span className="text-[13px]" style={{ color: 'var(--color-ink-3)' }}>
          {relativeTime(report.createdAt)} · {formatDuration(report.durationMs)}
        </span>
      </div>

      {/* Body: sidebar + content */}
      <div className="flex flex-1 overflow-hidden">

        {/* Sidebar */}
        <aside
          className="hidden md:flex flex-col w-[210px] shrink-0 sticky top-[96px] self-start border-r overflow-y-auto"
          style={{
            background: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
            maxHeight: 'calc(100vh - 96px)',
          }}
        >
          <div className="py-4">
            <p
              className="px-4 text-[10px] font-bold uppercase tracking-[.07em] mb-1"
              style={{ color: 'var(--color-ink-3)' }}
            >
              Sections
            </p>
            {SIDEBAR_SECTIONS.map((sec) => {
              const isActive = activeSection === sec.id;
              const issueCount =
                sec.id === 'issues'
                  ? report.issues.filter((i) => i.severity !== 'passed').length
                  : undefined;
              return (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className="flex items-center gap-2 mx-2 px-2.5 py-1.5 rounded-[9px] text-[13px] no-underline transition-all duration-150"
                  style={{
                    background: isActive ? 'var(--color-accent-tint)' : 'transparent',
                    color: isActive ? 'var(--color-accent-deep)' : 'var(--color-ink-2)',
                    fontWeight: isActive ? 600 : 400,
                    textDecoration: 'none',
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: isActive ? 'var(--color-accent)' : 'var(--color-border-2)' }}
                  />
                  <span className="flex-1">{sec.label}</span>
                  {issueCount !== undefined && issueCount > 0 && (
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                      style={{ background: 'var(--color-crit-tint)', color: 'var(--color-crit)' }}
                    >
                      {issueCount}
                    </span>
                  )}
                </a>
              );
            })}
          </div>
        </aside>

        {/* Main scrollable content */}
        <main ref={mainRef} className="flex-1 overflow-y-auto px-6 py-8 flex flex-col gap-6">

          {/* ── Overview ── */}
          <section id="overview">
            {report.blockedAccess && (
              <div
                className="rounded-[20px] border p-4 mb-4 flex gap-3 items-start"
                style={{ background: severityTintColor('critical'), borderColor: severityColor('critical') }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="shrink-0 mt-0.5" style={{ color: severityColor('critical') }}>
                  <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div>
                  <p className="text-[13px] font-bold" style={{ color: severityColor('critical') }}>
                    Scan likely blocked by bot protection (HTTP {report.blockedAccess.statusCode})
                  </p>
                  <p className="text-[13px] mt-1" style={{ color: 'var(--color-ink-2)' }}>
                    {report.blockedAccess.message}
                  </p>
                </div>
              </div>
            )}
            <div
              className="animate-in relative overflow-hidden rounded-[20px] border p-6 flex items-center gap-6"
              style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', boxShadow: 'var(--shadow)' }}
            >
              <ScoreRing score={report.scores.overall} size={88} />
              <div className="relative flex flex-col gap-2">
                <h1 className="text-[21px] font-bold tracking-[-0.4px]" style={{ color: 'var(--color-ink)', fontFamily: 'var(--font-display)' }}>
                  {domain}
                </h1>
                <div className="flex items-center gap-2">
                  <span
                    className="text-[13px] font-bold px-3 py-0.5 rounded-full"
                    style={{ background: scoreTintColor(report.scores.overall), color: scoreColor(report.scores.overall) }}
                  >
                    Grade {scoreGrade(report.scores.overall)} · {scoreLabel(report.scores.overall)}
                  </span>
                </div>
                <div className="flex gap-5 mt-1">
                  {[
                    ['Pages', report.meta.pagesScanned],
                    ['Links checked', report.meta.linksChecked],
                    ['Images', report.meta.imagesChecked],
                    ['Console errors', report.meta.consoleErrors],
                  ].map(([label, val]) => (
                    <div key={label as string}>
                      <p className="text-[20px] font-bold leading-none tabular" style={{ color: 'var(--color-ink)', fontVariantNumeric: 'tabular-nums' }}>
                        {val}
                      </p>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-ink-3)' }}>{label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* ── Score Cards ── */}
          <section id="scores">
            <p className="text-[11px] font-bold uppercase tracking-[.06em] mb-3" style={{ color: 'var(--color-ink-3)' }}>
              Viewport Scores
            </p>
            <div className="flex flex-col gap-4 mb-4">
              {scoreGroups.map((group) => (
                <div key={group.label}>
                  <p className="text-[12px] font-semibold mb-2" style={{ color: 'var(--color-ink-2)' }}>
                    {group.label}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {scoreItems(group.scores).map((item) => (
                      <ScoreCard
                        key={`${group.label}-${item.label}`}
                        label={item.label}
                        score={item.score}
                        href="#issues"
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Bar chart */}
            <div
              className="rounded-[20px] border p-5"
              style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', boxShadow: 'var(--shadow-sm)' }}
            >
              <p className="text-[12px] font-semibold mb-4" style={{ color: 'var(--color-ink-2)' }}>Score breakdown</p>
              {mounted && (
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart
                    data={barData}
                    margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                    barSize={32}
                  >
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: 'var(--color-ink-3)', fontFamily: 'var(--font-sans)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: 'var(--color-ink-3)', fontFamily: 'var(--font-sans)' }}
                      axisLine={false}
                      tickLine={false}
                      tickCount={5}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--color-sunken)' }}
                      contentStyle={{
                        background: 'var(--color-surface)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 7,
                        fontSize: 12,
                        fontFamily: 'var(--font-sans)',
                        boxShadow: 'var(--shadow)',
                      }}
                      formatter={(val) => [val === null ? 'Unavailable' : `${val} / 100`, 'Score']}
                    />
                    <Bar dataKey="score" radius={[4, 4, 0, 0]}>
                      {barData.map((item, i) => (
                        <Cell key={i} fill={scoreColor(item.score)} fillOpacity={0.85} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}

              {/* Radar chart */}
              <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--color-border)' }}>
                <p className="text-[12px] font-semibold mb-2" style={{ color: 'var(--color-ink-2)' }}>Coverage radar</p>
                {mounted && (
                  <ResponsiveContainer width="100%" height={200}>
                    <RadarChart
                      data={radarData}
                    >
                      <PolarGrid stroke="var(--color-border)" />
                      <PolarAngleAxis
                        dataKey="subject"
                        tick={{ fontSize: 11, fill: 'var(--color-ink-3)', fontFamily: 'var(--font-sans)' }}
                      />
                      <Radar
                        name="Desktop"
                        dataKey="Desktop"
                        stroke="var(--color-accent)"
                        fill="var(--color-accent)"
                        fillOpacity={0.15}
                        strokeWidth={1.5}
                      />
                      <Radar
                        name="Mobile"
                        dataKey="Mobile"
                        stroke="var(--color-warn)"
                        fill="var(--color-warn)"
                        fillOpacity={0.08}
                        strokeWidth={1.5}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </section>

          {/* ── Issue Summary ── */}
          <section id="issue-summary">
            <p className="text-[11px] font-bold uppercase tracking-[.06em] mb-3" style={{ color: 'var(--color-ink-3)' }}>
              Issue Summary
            </p>
            <div className="grid grid-cols-3 gap-3">
              {([
                { label: 'Critical', count: critCount, sev: 'critical' as Severity },
                { label: 'Warnings', count: warnCount, sev: 'warning' as Severity },
                { label: 'Passed',   count: passCount, sev: 'passed' as Severity },
              ] as const).map(({ label, count, sev }) => (
                <button
                  key={sev}
                  onClick={() => { setFilter(sev); document.getElementById('issues')?.scrollIntoView({ behavior: 'smooth' }); }}
                  className="card-interactive flex items-center gap-3 rounded-[20px] border p-4 text-left"
                  style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', boxShadow: 'var(--shadow-sm)' }}
                >
                  <div
                    className="w-[3px] h-8 rounded-full shrink-0"
                    style={{ background: severityColor(sev) }}
                  />
                  <div>
                    <p
                      className="text-[25px] font-extrabold leading-none tabular"
                      style={{ color: severityColor(sev), fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-display)' }}
                    >
                      {count}
                    </p>
                    <p className="text-[12px] mt-0.5" style={{ color: 'var(--color-ink-2)' }}>{label}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* ── Issues List ── */}
          <section id="issues">
            {/* Filter bar */}
            <div className="flex items-center gap-2 mb-3">
              <p className="text-[11px] font-bold uppercase tracking-[.06em] mr-2" style={{ color: 'var(--color-ink-3)' }}>
                Issues
              </p>
              {(['all', 'critical', 'warning', 'passed'] as const).map((f) => {
                const count = f === 'all' ? report.issues.length
                  : report.issues.filter((i) => i.severity === f).length;
                const isActive = filter === f;
                return (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className="px-3.5 py-1 rounded-full text-[12px] font-medium capitalize transition-colors duration-150"
                    style={{
                      background: isActive ? (f === 'all' ? 'var(--color-ink)' : severityTintColor(f as Severity)) : 'var(--color-sunken)',
                      color: isActive ? (f === 'all' ? '#fff' : severityColor(f as Severity)) : 'var(--color-ink-2)',
                      border: '1px solid',
                      borderColor: isActive ? 'transparent' : 'var(--color-border)',
                    }}
                  >
                    {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)} ({count})
                  </button>
                );
              })}
            </div>

            {(visibleIssueGroups.length > 0
              || (!report.groupingUsed && report.groupingNote && report.groupingNote !== 'AI is turned off in Settings.')) && (
              <div className="mb-3">
                {visibleIssueGroups.length > 0 ? (
                  <span
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium px-2.5 py-1 rounded-full"
                    style={{ background: 'var(--color-accent-tint)', color: 'var(--color-accent)' }}
                  >
                    🔗 AI grouped {groupedIssueIds.size} issue{groupedIssueIds.size === 1 ? '' : 's'} into{' '}
                    {visibleIssueGroups.length} root cause{visibleIssueGroups.length === 1 ? '' : 's'}
                  </span>
                ) : (
                  <span className="text-[12px]" style={{ color: 'var(--color-ink-3)' }}>
                    AI issue grouping was not used for this report: {report.groupingNote}
                  </span>
                )}
              </div>
            )}

            <div
              className="rounded-[20px] border overflow-hidden"
              style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', boxShadow: 'var(--shadow-sm)' }}
            >
              {visibleIssueGroups.length === 0 && ungroupedFilteredIssues.length === 0 ? (
                <div className="py-12 flex flex-col items-center gap-2" style={{ color: 'var(--color-ink-3)' }}>
                  <span>No issues for this filter.</span>
                </div>
              ) : (
                <>
                  {visibleIssueGroups.map((group) => (
                    <IssueGroupCard key={group.id} group={group} allIssues={report.issues} />
                  ))}
                  {ungroupedFilteredIssues.map((issue) => <IssueRow key={issue.id} issue={issue} />)}
                </>
              )}
            </div>
          </section>

          {/* ── AI Summary ── */}
          <section id="ai-summary">
            <div
              className="rounded-[20px] border border-l-[3px] p-5 flex flex-col gap-3"
              style={{
                background: 'var(--color-accent-tint)',
                borderColor: 'var(--color-border)',
                borderLeftColor: 'var(--color-accent)',
              }}
            >
              <div className="flex items-center gap-2">
                <div
                  className="w-5 h-5 rounded-[6px] flex items-center justify-center text-[8px] font-black text-white shrink-0"
                  style={{ background: 'var(--color-accent)' }}
                >
                  QA
                </div>
                <p className="text-[11px] font-bold uppercase tracking-[.06em]" style={{ color: 'var(--color-accent-deep)' }}>
                  Scan Summary
                </p>
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                  style={report.aiUsed
                    ? { background: 'var(--color-accent)', color: '#fff' }
                    : { background: 'var(--color-sunken)', color: 'var(--color-ink-3)' }}
                >
                  {report.aiUsed ? 'AI-generated' : 'Standard summary'}
                </span>
              </div>
              <p className="text-[14px] leading-[1.7]" style={{ color: 'var(--color-ink-2)' }}>
                {report.aiSummary}
              </p>
              {!report.aiUsed && report.aiNote && (
                <p className="text-[12px]" style={{ color: 'var(--color-ink-3)' }}>
                  AI was not used for this report: {report.aiNote}
                </p>
              )}
            </div>
          </section>

          {/* ── Recommendations ── */}
          <section id="recommendations">
            <p className="text-[11px] font-bold uppercase tracking-[.06em] mb-3" style={{ color: 'var(--color-ink-3)' }}>
              Recommendations
            </p>
            <div
              className="rounded-[20px] border overflow-hidden"
              style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', boxShadow: 'var(--shadow-sm)' }}
            >
              {report.recommendations.length === 0 ? (
                <div className="py-10 flex justify-center text-[13.5px]" style={{ color: 'var(--color-ink-3)' }}>
                  No recommendations were generated from this scan.
                </div>
              ) : report.recommendations.map((rec, i) => (
                <div
                  key={rec.id}
                  className="flex gap-3 p-4"
                  style={{ borderBottom: i < report.recommendations.length - 1 ? '1px solid var(--color-border)' : 'none' }}
                >
                  <div
                    className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-extrabold shrink-0 mt-0.5 text-white"
                    style={{ background: 'var(--color-accent)' }}
                  >
                    {i + 1}
                  </div>
                  <div className="flex-1">
                    <p className="text-[14px] font-semibold" style={{ color: 'var(--color-ink)' }}>
                      {rec.title}
                    </p>
                    <p className="text-[13.5px] mt-1" style={{ color: 'var(--color-ink-2)' }}>
                      {rec.description}
                    </p>
                    <span
                      className="inline-block mt-2 text-[11px] font-semibold px-2 py-0.5 rounded-full capitalize"
                      style={{
                        background: rec.impact === 'high' ? 'var(--color-crit-tint)' : rec.impact === 'medium' ? 'var(--color-warn-tint)' : 'var(--color-pass-tint)',
                        color: rec.impact === 'high' ? 'var(--color-crit)' : rec.impact === 'medium' ? 'var(--color-warn)' : 'var(--color-pass)',
                      }}
                    >
                      {rec.impact} impact
                    </span>
                    <div className="grid sm:grid-cols-3 gap-2 mt-3">
                      {[
                        ['Why it works', rec.whyItWorks],
                        ['Estimated time', rec.estimatedTime],
                        ['Difficulty', rec.difficulty],
                        ['Expected improvement', rec.expectedImprovement],
                      ].filter(([, value]) => Boolean(value)).map(([label, value]) => (
                        <div key={label} className="rounded-[10px] px-3 py-2" style={{ background: 'var(--color-sunken)' }}>
                          <p className="text-[10px] font-bold uppercase tracking-[.05em]" style={{ color: 'var(--color-ink-3)' }}>
                            {label}
                          </p>
                          <p className="text-[12.5px] mt-1" style={{ color: 'var(--color-ink-2)' }}>
                            {value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ── Pages Crawled ── */}
          <section id="pages">
            <p className="text-[11px] font-bold uppercase tracking-[.06em] mb-3" style={{ color: 'var(--color-ink-3)' }}>
              Pages Crawled
            </p>
            <div
              className="rounded-[20px] border overflow-hidden"
              style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', boxShadow: 'var(--shadow-sm)' }}
            >
              <div
                className="overflow-x-auto"
                style={{ overflowX: 'auto' }}
              >
                <table className="w-full text-[13.5px] border-collapse">
                  <thead>
                    <tr style={{ background: 'var(--color-sunken)', borderBottom: '1px solid var(--color-border)' }}>
                      {['URL', 'Title', 'Status', 'Load time', 'Issues'].map((h) => (
                        <th
                          key={h}
                          className="text-left px-4 py-2.5 text-[11px] font-bold uppercase tracking-[.05em]"
                          style={{ color: 'var(--color-ink-3)' }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.pages.map((page, i) => (
                      <tr
                        key={page.url}
                        className="row-hover"
                        style={{ borderBottom: i < report.pages.length - 1 ? '1px solid var(--color-border)' : 'none' }}
                      >
                        <td
                          className="px-4 py-3 font-mono"
                          style={{ color: 'var(--color-ink-2)', fontFamily: 'var(--font-mono)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        >
                          {page.url}
                        </td>
                        <td
                          className="px-4 py-3"
                          style={{ color: 'var(--color-ink-2)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        >
                          {page.title}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                            style={{
                              background: page.statusCode === null ? 'var(--color-sunken)' : page.statusCode < 400 ? 'var(--color-pass-tint)' : 'var(--color-crit-tint)',
                              color: page.statusCode === null ? 'var(--color-ink-3)' : page.statusCode < 400 ? 'var(--color-pass)' : 'var(--color-crit)',
                            }}
                          >
                            {page.statusCode ?? 'N/A'}
                          </span>
                        </td>
                        <td
                          className="px-4 py-3 tabular"
                          style={{ color: page.loadTimeMs > 2000 ? 'var(--color-warn)' : 'var(--color-ink-2)', fontVariantNumeric: 'tabular-nums' }}
                        >
                          {(page.loadTimeMs / 1000).toFixed(2)}s
                        </td>
                        <td className="px-4 py-3 tabular" style={{ color: 'var(--color-ink-2)', fontVariantNumeric: 'tabular-nums' }}>
                          {page.issueCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

        </main>
      </div>
    </div>
  );
}
