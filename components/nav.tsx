'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

interface NavProps {
  backHref?: string;
  right?: ReactNode;
}

export default function Nav({ backHref, right }: NavProps) {
  return (
    <header
      className="sticky top-0 z-50 h-13 flex items-center gap-3 px-6 border-b"
      style={{
        background: 'rgba(244,246,250,0.92)',
        backdropFilter: 'blur(14px)',
        borderColor: 'var(--color-border)',
      }}
    >
      {backHref && (
        <Link
          href={backHref}
          className="flex items-center justify-center w-7 h-7 rounded text-sm shrink-0"
          style={{ background: 'var(--color-sunken)', color: 'var(--color-ink-2)', textDecoration: 'none' }}
          aria-label="Go back"
        >
          ←
        </Link>
      )}

      <Link href="/" className="flex items-center gap-2 shrink-0" style={{ textDecoration: 'none' }}>
        <span
          className="flex items-center justify-center w-5.5 h-5.5 rounded-sm text-[11px] font-extrabold text-white shrink-0 select-none"
          style={{ background: 'var(--color-accent)', letterSpacing: '-0.5px' }}
        >
          SW
        </span>
        <span className="font-semibold text-[14px]" style={{ color: 'var(--color-ink)', letterSpacing: '-0.2px' }}>
          SiteWatch
        </span>
      </Link>

      <div className="flex-1" />

      {right && (
        <div className="flex items-center gap-2">{right}</div>
      )}
    </header>
  );
}
