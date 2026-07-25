import type { LayoutResult } from '@/lib/types';
import type { PageSnapshot } from '../../types';

export function analyzeLayout(snapshots: PageSnapshot[]): LayoutResult {
  const findings = snapshots.flatMap((snapshot) => snapshot.layoutFindings);
  return {
    pagesChecked: snapshots.length,
    findings,
  };
}
