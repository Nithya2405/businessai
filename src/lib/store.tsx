import {
  createContext, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { parseCSV, readFileText, validateCSVFile, type ParsedCSV } from './csv';

export interface DatasetMeta {
  id: string;
  fileName: string;
  size: number;
  addedAt: number;
  status: 'ready' | 'error';
  error?: string;
  warnings: string[];
  headers: string[];
  rowCount: number;
  knownTable: string | null;
}

interface StoreState {
  datasets: DatasetMeta[];
  activeId: string | null;
  loading: boolean;
  addFiles: (files: File[]) => Promise<{ added: number; failed: { name: string; reason: string }[] }>;
  removeDataset: (id: string) => Promise<void>;
  setActive: (id: string | null) => void;
  getTable: (id: string) => Promise<ParsedCSV | null>;
  preview: (id: string, limit?: number) => Promise<{ headers: string[]; rows: string[][] } | null>;
  getRawText: (id: string) => Promise<string | null>;
}

const StoreCtx = createContext<StoreState | null>(null);

/* ---------- IndexedDB (minimal promise wrapper) ---------- */
const DB_NAME = 'businessai';
const STORE = 'datasets';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key: string, value: unknown) {
  const db = await openDB();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

async function idbDel(key: string) {
  const db = await openDB();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const META_KEY = '__meta__';
const rawKey = (id: string) => `raw:${id}`;

/* ---------- Provider ---------- */
export function DatasetProvider({ children }: { children: ReactNode }) {
  const [datasets, setDatasets] = useState<DatasetMeta[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const parsedCache = useRef(new Map<string, ParsedCSV>());
  const textCache = useRef(new Map<string, string>());

  // Hydrate metadata from IndexedDB on mount
  useEffect(() => {
    (async () => {
      try {
        const meta = await idbGet<DatasetMeta[]>(META_KEY);
        if (meta && meta.length) {
          setDatasets(meta);
          setActiveId((cur) => cur ?? meta[0].id);
        }
      } catch {
        // IndexedDB unavailable (private mode etc.) — continue in-memory only
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const persistMeta = async (list: DatasetMeta[]) => {
    datasetsRef.current = list;
    setDatasets(list);
    try { await idbSet(META_KEY, list); } catch { /* non-fatal */ }
  };

  const addFiles = async (files: File[]) => {
    const failed: { name: string; reason: string }[] = [];
    let added = 0;

    for (const file of files) {
      if (datasetsRef.current.some((d) => d.fileName === file.name)) {
        failed.push({ name: file.name, reason: 'A dataset with this filename is already imported.' });
        continue;
      }
      const v = await validateCSVFile(file);
      if (!v.ok) {
        failed.push({ name: file.name, reason: v.errors[0] ?? 'Validation failed' });
        continue;
      }

      const id = crypto.randomUUID();
      const text = await readFileText(file);
      const { headers, rows } = parseCSV(text);

      const meta: DatasetMeta = {
        id,
        fileName: file.name,
        size: file.size,
        addedAt: Date.now(),
        status: 'ready',
        warnings: v.warnings,
        headers,
        rowCount: rows.length,
        knownTable: v.knownTable,
      };

      textCache.current.set(id, text);
      parsedCache.current.set(id, { headers, rows });
      await persistMeta([...datasetsRef.current, meta]);
      try { await idbSet(rawKey(id), text); } catch { /* keep in memory */ }
      added++;
    }
    return { added, failed };
  };

  // ref mirror to avoid stale closure in addFiles
  const datasetsRef = useRef<DatasetMeta[]>([]);
  datasetsRef.current = datasets;

  const removeDataset = async (id: string) => {
    const next = datasets.filter((d) => d.id !== id);
    parsedCache.current.delete(id);
    textCache.current.delete(id);
    await persistMeta(next);
    try { await idbDel(rawKey(id)); } catch { /* non-fatal */ }
    setActiveId((cur) => (cur === id ? next[0]?.id ?? null : cur));
  };

  const setActive = (id: string | null) => setActiveId(id);

  const getTable = async (id: string): Promise<ParsedCSV | null> => {
    const cached = parsedCache.current.get(id);
    if (cached) return cached;
    let text = textCache.current.get(id);
    if (!text) {
      try { text = await idbGet<string>(rawKey(id)); } catch { /* ignore */ }
      if (!text) return null;
      textCache.current.set(id, text);
    }
    const parsed = parseCSV(text);
    parsedCache.current.set(id, parsed);
    return parsed;
  };

  const preview = async (id: string, limit = 50) => {
    const t = await getTable(id);
    if (!t) return null;
    return { headers: t.headers, rows: t.rows.slice(0, limit) };
  };

  const getRawText = async (id: string): Promise<string | null> => {
    let text: string | null | undefined = textCache.current.get(id);
    if (!text) {
      try { text = await idbGet<string>(rawKey(id)) ?? null; } catch { text = null; }
      if (text) textCache.current.set(id, text);
    }
    return text ?? null;
  };

  const value = useMemo<StoreState>(() => ({
    datasets, activeId, loading, addFiles, removeDataset, setActive, getTable, preview, getRawText,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [datasets, activeId, loading]);

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useDatasets() {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useDatasets must be used inside DatasetProvider');
  return ctx;
}

/** Find a dataset by its known Olist table name. */
export function findTable(datasets: DatasetMeta[], table: string): DatasetMeta | undefined {
  return datasets.find((d) => d.knownTable === table || d.fileName === `${table}.csv`);
}
