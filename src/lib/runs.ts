// Lightweight persistence for model run history (forecast + anomaly runs).
import type { ForecastOutput } from './forecast';

export interface ForecastRun {
  id: string;
  kind: 'forecast';
  ranAt: number;
  metric: string;
  frequency: string;
  horizon: number;
  points: number;
  trainSize: number;
  testSize: number;
  mae: number;
  rmse: number;
  mape: number | null;
  baselineMae: number;
  modelBetter: boolean;
  output: ForecastOutput;
}

export interface AnomalyRun {
  id: string;
  kind: 'anomaly';
  ranAt: number;
  metric: string;
  method: string;
  sensitivity: string;
  points: number;
  anomaliesFound: number;
}

export interface ModelRun {
  id: string;
  kind: 'model';
  ranAt: number;
  target: string;
  trainSize: number;
  positives: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  auc: number;
  logLoss: number;
  threshold: number;
  confusion: { tp: number; fp: number; tn: number; fn: number };
  featureCount: number;
  model: unknown; // serialized TrainedModel
}

export type RunRecord = ForecastRun | AnomalyRun | ModelRun;

const KEY = 'businessai_runs_v1';
const MAX_RUNS = 30;

export function loadRuns(): RunRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as RunRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveRun(run: RunRecord) {
  try {
    const runs = loadRuns();
    runs.unshift(run);
    localStorage.setItem(KEY, JSON.stringify(runs.slice(0, MAX_RUNS)));
  } catch { /* storage full — ignore */ }
}

export function deleteRun(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(loadRuns().filter((r) => r.id !== id)));
  } catch { /* ignore */ }
}

export function clearRuns() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
