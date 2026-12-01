// Persists in-progress wizard state (including the uploaded File objects) to
// IndexedDB so a refresh doesn't lose the user's place. Browser-only storage —
// nothing is sent to a server. shortcut: single global slot (no per-user/key
// scoping), fine since this is a single-operator local tool.
import { ExcludedItem, RequestCategory, SeriesType, ShortlistRow } from "./types";
import type { ParentMeta } from "./boardColumns";

const DB_NAME = "shotlist-wizard";
const STORE = "state";
const KEY = "current";

export interface WizardState {
  step: 1 | 2 | 3 | 4 | 5;
  pimFile: File | null;
  seriesNo: string;
  seriesType: SeriesType | null;
  category: RequestCategory | null;
  packageFile: File | null;
  rows: ShortlistRow[];
  parentMeta: Record<string, ParentMeta>;
  excluded: number;
  ignored: number;
  excludedItems: ExcludedItem[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveWizardState(state: WizardState): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(state, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Storage can fail (private browsing, quota, etc.) — non-fatal, just skip persistence.
  }
}

export async function loadWizardState(): Promise<WizardState | null> {
  try {
    const db = await openDb();
    const result = await new Promise<WizardState | null>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearWizardState(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
