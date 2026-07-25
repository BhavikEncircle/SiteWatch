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
      className="glass sticky top-0 z-50 h-14 flex items-center gap-3 px-6 border-b"
      style={{ borderColor: 'var(--color-border)' }}
    >
      {backHref && (
        <Link
          href={backHref}
          className="btn-ghost flex items-center justify-center w-7 h-7 rounded-full text-sm shrink-0"
          style={{ background: 'var(--color-sunken)', color: 'var(--color-ink-2)', textDecoration: 'none' }}
          aria-label="Go back"
        >
          ←
        </Link>
      )}

      <Link href="/" className="flex items-center gap-2 shrink-0" style={{ textDecoration: 'none' }}>
        <span
          className="flex items-center justify-center w-7 h-7 rounded-[9px] text-[12px] font-extrabold text-white shrink-0 select-none"
          style={{ background: 'var(--color-accent)', letterSpacing: '-0.5px', fontFamily: 'var(--font-display)' }}
        >
          SW
        </span>
        <span
          className="font-semibold text-[15px]"
          style={{ color: 'var(--color-ink)', letterSpacing: '-0.3px', fontFamily: 'var(--font-display)' }}
        >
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
