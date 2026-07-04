import type { ConsoleScanResult } from '@/lib/types';
import type { PageSnapshot } from '../../types';

export function analyzeConsoleErrors(snapshots: PageSnapshot[]): ConsoleScanResult {
  return {
    httpStatus: snapshots[0]?.statusCode ?? null,
    consoleErrors: snapshots.flatMap((snapshot) => snapshot.consoleErrors),
    pageErrors: snapshots.flatMap((snapshot) => snapshot.pageErrors),
    failedNetworkRequests: snapshots.flatMap((snapshot) => snapshot.failedNetworkRequests),
  };
}

