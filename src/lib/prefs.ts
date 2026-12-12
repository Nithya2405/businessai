// User preferences persisted in localStorage.

export interface AppPrefs {
  displayName: string;
  email: string;
  defaultFrequency: 'day' | 'week' | 'month';
  defaultHorizon: number;
  anomalyMethod: 'iqr' | 'zscore' | 'isolation';
  anomalySensitivity: number;
  density: 'comfortable' | 'compact';
  notifications: { emailDigest: boolean; anomalyAlerts: boolean; forecastReady: boolean };
  dataset: { autoSelectFirst: boolean };
}

export const DEFAULT_PREFS: AppPrefs = {
  displayName: 'John Doe',
  email: 'john.doe@businessai.local',
  defaultFrequency: 'month',
  defaultHorizon: 6,
  anomalyMethod: 'iqr',
  anomalySensitivity: 1.5,
  density: 'comfortable',
  notifications: { emailDigest: true, anomalyAlerts: true, forecastReady: false },
  dataset: { autoSelectFirst: true },
};

const KEY = 'businessai_prefs_v1';

export function loadPrefs(): AppPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      notifications: { ...DEFAULT_PREFS.notifications, ...(parsed.notifications ?? {}) },
      dataset: { ...DEFAULT_PREFS.dataset, ...(parsed.dataset ?? {}) },
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(p: AppPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ }
}

export function applyDensity(d: AppPrefs['density']) {
  document.documentElement.dataset.density = d;
}
