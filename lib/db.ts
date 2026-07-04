import type { ScanReport } from './types';

const DB_NAME = 'sitewatch';
const LEGACY_DB_NAME = 'sitepulse';
const DB_VERSION = 1;
const STORE = 'reports';

let migrated = false;

function openNamedDB(name: string): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  return new Promise((resolve, reject) => {
    // Timeout so a blocked/stuck DB never hangs the UI
    const timer = setTimeout(() => reject(new Error('IndexedDB timeout')), 3000);
    const done = (fn: () => void) => { clearTimeout(timer); fn(); };

    const req = indexedDB.open(name, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    req.onsuccess  = () => done(() => resolve(req.result));
    req.onerror    = () => done(() => reject(req.error));
    req.onblocked  = () => done(() => reject(new Error('IndexedDB blocked')));
  });
}

function getAllFrom(db: IDBDatabase): Promise<ScanReport[]> {
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result as ScanReport[]);
    req.onerror = () => reject(req.error);
  });
}

function putAllInto(db: IDBDatabase, records: ScanReport[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    records.forEach((record) => store.put(record));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// One-time copy of any reports saved under the old "sitepulse" database name
// into "sitewatch", then removes the old database. Runs at most once per
// page load; skipped entirely on browsers without indexedDB.databases() to
// avoid ever creating a phantom legacy database.
async function migrateLegacyDb(): Promise<void> {
  if (migrated) return;
  migrated = true;
  if (typeof window === 'undefined' || !('indexedDB' in window) || !indexedDB.databases) return;

  try {
    const existing = await indexedDB.databases();
    if (!existing.some((entry) => entry.name === LEGACY_DB_NAME)) return;

    const legacyDb = await openNamedDB(LEGACY_DB_NAME);
    const records = await getAllFrom(legacyDb);
    legacyDb.close();

    if (records.length) {
      const newDb = await openNamedDB(DB_NAME);
      await putAllInto(newDb, records);
      newDb.close();
    }

    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(LEGACY_DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  } catch {
    // Best-effort migration; normal operation continues on the new db regardless.
  }
}

async function openDB(): Promise<IDBDatabase> {
  await migrateLegacyDb();
  return openNamedDB(DB_NAME);
}

export async function saveReport(report: ScanReport): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).put(report);
    req.onsuccess = () => resolve();
    req.onerror   = () => reject(req.error);
  });
}

function isValidReport(value: unknown): value is ScanReport {
  const r = value as ScanReport | undefined;
  return !!r && !!r.scores && !!r.scores.desktop && !!r.scores.mobile;
}

// A brief mid-development bug (fixed) could have persisted aiSummary as
// { text, usedAi } instead of a plain string. Self-heal any such records on
// read so they don't crash the report page.
function normalizeReport(report: ScanReport): ScanReport {
  if (typeof report.aiSummary === 'string') return report;
  const legacy = report.aiSummary as unknown as { text?: unknown };
  return { ...report, aiSummary: typeof legacy?.text === 'string' ? legacy.text : '' };
}

export async function getReport(id: string): Promise<ScanReport | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
    req.onsuccess = () => {
      const result = req.result as ScanReport | undefined;
      resolve(isValidReport(result) ? normalizeReport(result) : undefined);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getAllReports(): Promise<ScanReport[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    req.onsuccess = () =>
      resolve((req.result as ScanReport[]).filter(isValidReport).map(normalizeReport).sort((a, b) => b.createdAt - a.createdAt));
    req.onerror = () => reject(req.error);
  });
}

export async function deleteReport(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id);
    req.onsuccess = () => resolve();
    req.onerror   = () => reject(req.error);
  });
}
