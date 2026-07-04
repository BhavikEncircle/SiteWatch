import type { Score, Severity } from './types';

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function scoreColor(score: Score): string {
  if (score === null) return 'var(--color-ink-3)';
  if (score >= 80) return 'var(--color-pass)';
  if (score >= 50) return 'var(--color-warn)';
  return 'var(--color-crit)';
}

export function scoreTintColor(score: Score): string {
  if (score === null) return 'var(--color-sunken)';
  if (score >= 80) return 'var(--color-pass-tint)';
  if (score >= 50) return 'var(--color-warn-tint)';
  return 'var(--color-crit-tint)';
}

export function scoreGrade(score: Score): string {
  if (score === null) return '—';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

export function scoreLabel(score: Score): string {
  if (score === null) return 'Unavailable';
  if (score >= 90) return 'Excellent';
  if (score >= 80) return 'Good';
  if (score >= 70) return 'Needs Work';
  if (score >= 60) return 'Poor';
  return 'Critical';
}

export function severityColor(severity: Severity): string {
  if (severity === 'critical') return 'var(--color-crit)';
  if (severity === 'warning') return 'var(--color-warn)';
  return 'var(--color-pass)';
}

export function severityTintColor(severity: Severity): string {
  if (severity === 'critical') return 'var(--color-crit-tint)';
  if (severity === 'warning') return 'var(--color-warn-tint)';
  return 'var(--color-pass-tint)';
}

export function formatDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function formatUrl(url: string): string {
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return `https://${url}`;
  }
  return url;
}

export function relativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

export function scoreSvgPath(score: Score, radius = 32): { dasharray: number; dashoffset: number } {
  const circumference = 2 * Math.PI * radius;
  const dashoffset = circumference * (1 - (score ?? 0) / 100);
  return { dasharray: circumference, dashoffset };
}

export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
