import type { AccessibilityResult } from '@/lib/types';
import type { PageSnapshot } from '../../types';

export function analyzeAccessibility(snapshots: PageSnapshot[]): AccessibilityResult {
  const violations = snapshots.flatMap((snapshot) => snapshot.accessibilityViolations);
  return {
    pagesChecked: snapshots.length,
    violationCount: violations.length,
    violations,
  };
}

