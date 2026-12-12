import type { DatasetMeta } from './store';
import type { ParsedCSV } from './csv';
import { colIndex } from './analytics';
import { findTable } from './store';
import type { SeriesPoint } from './forecast';
import { buildSeries, type Frequency } from './forecast';

export type AnomalyMethod = 'iqr' | 'zscore' | 'isolation';

export interface Anomaly {
  period: string;
  label: string;
  value: number;
  expected: number;
  deviation: number;        // absolute
  deviationPct: number | null;
  score: number;            // method-specific magnitude
  severity: 'low' | 'medium' | 'high';
  method: AnomalyMethod;
  explanation: string;
}

export interface AnomalyResult {
  series: (SeriesPoint & { anomalous: boolean })[];
  anomalies: Anomaly[];
  method: AnomalyMethod;
  metricLabel: string;
}

/* ---------- stats helpers ---------- */

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
}

function median(sorted: number[]): number {
  return quantile(sorted, 0.5);
}

/** Rolling median baseline (window = 2*radius+1, centered, edge-padded). */
function rollingMedian(values: number[], radius = 7): number[] {
  const n = values.length;
  const out = new Array<number>(n);
  const sortedWindow: number[] = [];
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - radius);
    const hi = Math.min(n - 1, i + radius);
    const win = values.slice(lo, hi + 1).sort((a, b) => a - b);
    out[i] = median(win);
    void sortedWindow;
  }
  return out;
}

function severityFor(score: number): Anomaly['severity'] {
  if (score >= 3) return 'high';
  if (score >= 1.8) return 'medium';
  return 'low';
}

/* ---------- Isolation Forest (simple, self-contained) ---------- */

function cFactor(n: number): number {
  if (n <= 1) return 1;
  let sum = 0;
  for (let i = 1; i <= n - 1; i++) sum += 1 / i;
  return 2 * (sum + Math.log(n - 1) / Math.E) - (2 * (n - 1)) / n;
}

function isolationScores(values: number[], trees = 100, sampleSize = 256, seed = 42): number[] {
  const n = values.length;
  if (n < 8) return values.map(() => 0);
  // simple LCG for reproducibility
  let s = seed;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

  const depth = Math.ceil(Math.log2(Math.min(sampleSize, n)));
  const paths: number[][] = [];

  for (let t = 0; t < trees; t++) {
    // subsample
    const idx = new Set<number>();
    while (idx.size < Math.min(sampleSize, n)) idx.add(Math.floor(rand() * n));
    const sample = [...idx].map((i) => values[i]);

    // build tree recursively as nested arrays [featureVal, left, right] — single feature here
    const build = (arr: number[], d: number): any => {
      if (arr.length <= 1 || d >= depth) return { size: arr.length };
      const min = Math.min(...arr), max = Math.max(...arr);
      if (min === max) return { size: arr.length };
      const split = min + rand() * (max - min);
      const left = arr.filter((v) => v < split);
      const right = arr.filter((v) => v >= split);
      return { split, left: build(left, d + 1), right: build(right, d + 1) };
    };
    paths.push([build(sample, 0)]);
  }

  const pathLength = (node: any, v: number, d: number): number => {
    if (!node.split && node.size !== undefined) {
      if (node.size <= 1) return d;
      return d + cFactor(node.size);
    }
    const next = v < node.split ? node.left : node.right;
    return pathLength(next, v, d + 1);
  };

  const c = cFactor(Math.min(sampleSize, n));
  return values.map((v) => {
    let sum = 0;
    for (const [tree] of paths) sum += pathLength(tree, v, 0);
    const avg = sum / trees;
    return Math.pow(2, -avg / c); // anomaly score 0..1
  });
}

/* ---------- main ---------- */

export function detectAnomalies(
  datasets: DatasetMeta[],
  tables: Record<string, ParsedCSV>,
  metric: 'orders' | 'revenue' | 'avg_review',
  freq: Frequency,
  method: AnomalyMethod,
  sensitivity: number, // iqr multiplier or z threshold
): AnomalyResult {
  let series: SeriesPoint[];
  let metricLabel: string;

  if (metric === 'avg_review') {
    // daily average review score series
    series = buildReviewSeries(datasets, tables, freq);
    metricLabel = `Average review score (${freq}ly)`;
  } else {
    series = buildSeries(datasets, tables, metric, freq);
    metricLabel = `${metric === 'orders' ? 'Order count' : 'Revenue'} (${freq}ly)`;
  }

  if (series.length < 10) {
    return { series: series.map((p) => ({ ...p, anomalous: false })), anomalies: [], method, metricLabel };
  }

  const values = series.map((p) => p.value);
  const baseline = rollingMedian(values, 7);
  const anomalies: Anomaly[] = [];
  const anomalousIdx = new Set<number>();

  if (method === 'iqr') {
    const sorted = [...values].sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25), q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    const lo = q1 - sensitivity * iqr, hi = q3 + sensitivity * iqr;
    values.forEach((v, i) => {
      if (v < lo || v > hi) {
        anomalousIdx.add(i);
        const expected = baseline[i];
        const dev = v - expected;
        const score = iqr > 0 ? Math.abs(v - (v > hi ? q3 : q1)) / iqr : Math.abs(dev);
        anomalies.push(makeAnomaly(series[i], expected, dev, score, method,
          `Value ${fmtVal(v)} is outside the IQR fence [${fmtVal(lo)}, ${fmtVal(hi)}] (Q1=${fmtVal(q1)}, Q3=${fmtVal(q3)}, IQR=${fmtVal(iqr)}).`));
      }
    });
  } else if (method === 'zscore') {
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length) || 1;
    values.forEach((v, i) => {
      const z = (v - mean) / sd;
      if (Math.abs(z) > sensitivity) {
        anomalousIdx.add(i);
        const expected = baseline[i];
        anomalies.push(makeAnomaly(series[i], expected, v - expected, Math.abs(z), method,
          `Z-score ${z.toFixed(2)} exceeds threshold ±${sensitivity} (mean=${fmtVal(mean)}, σ=${fmtVal(sd)}).`));
      }
    });
  } else {
    const scores = isolationScores(values);
    // contamination: flag the top `sensitivity`% of periods by anomaly score
    const k = Math.max(1, Math.floor((values.length * sensitivity) / 100));
    const flagged = scores.map((sc, i) => ({ sc, i })).sort((a, b) => b.sc - a.sc).slice(0, k);
    flagged.forEach(({ i }) => {
      anomalousIdx.add(i);
      const expected = baseline[i];
      anomalies.push(makeAnomaly(series[i], expected, values[i] - expected, scores[i] * 3, method,
        `Isolation Forest anomaly score ${scores[i].toFixed(3)} (path-length based; higher = more anomalous).`));
    });
  }

  return {
    series: series.map((p, i) => ({ ...p, anomalous: anomalousIdx.has(i) })),
    anomalies: anomalies.sort((a, b) => b.score - a.score),
    method,
    metricLabel,
  };
}

function makeAnomaly(p: SeriesPoint, expected: number, deviation: number, score: number, method: AnomalyMethod, base: string): Anomaly {
  const pct = expected !== 0 ? (deviation / Math.abs(expected)) * 100 : null;
  const direction = deviation > 0 ? 'above' : 'below';
  return {
    period: p.period,
    label: p.label,
    value: p.value,
    expected,
    deviation,
    deviationPct: pct,
    score,
    severity: severityFor(score),
    method,
    explanation: `${base} Observed ${fmtVal(p.value)} vs rolling-median baseline ${fmtVal(expected)} (${direction} by ${pct != null ? Math.abs(pct).toFixed(1) + '%' : fmtVal(Math.abs(deviation))}).`,
  };
}

function fmtVal(v: number): string {
  return Math.abs(v) >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 0 }) : v.toFixed(2);
}

/** Daily average review score series. */
function buildReviewSeries(datasets: DatasetMeta[], tables: Record<string, ParsedCSV>, freq: Frequency): SeriesPoint[] {
  const reviews = (() => { const m = findTable(datasets, 'olist_order_reviews_dataset'); return m ? tables[m.id] : null; })();
  const orders = (() => { const m = findTable(datasets, 'olist_orders_dataset'); return m ? tables[m.id] : null; })();
  if (!reviews || !orders) return [];

  // order_id -> purchase date
  const oi = colIndex(orders.headers, 'order_id');
  const op = colIndex(orders.headers, 'order_purchase_timestamp');
  const orderDate = new Map<string, Date>();
  if (oi >= 0 && op >= 0) {
    for (const r of orders.rows) {
      const oid = r[oi]?.trim();
      const d = new Date((r[op] ?? '').replace(' ', 'T'));
      if (oid && !isNaN(d.getTime())) orderDate.set(oid, d);
    }
  }

  const ri = { orderId: colIndex(reviews.headers, 'order_id'), score: colIndex(reviews.headers, 'review_score'), date: colIndex(reviews.headers, 'review_creation_date') };
  if (ri.orderId < 0 || ri.score < 0) return [];

  const buckets = new Map<string, { sum: number; n: number }>();
  for (const r of reviews.rows) {
    const s = parseFloat(r[ri.score] ?? '');
    if (isNaN(s)) continue;
    const oid = r[ri.orderId]?.trim();
    const d = orderDate.get(oid ?? '') ?? (ri.date >= 0 ? new Date((r[ri.date] ?? '').replace(' ', 'T')) : null);
    if (!d || isNaN(d.getTime())) continue;
    // reuse periodKey via buildSeries-like bucketing: import from forecast internals not exported — inline simple keys
    const key = freq === 'day' ? d.toISOString().slice(0, 10)
      : freq === 'month' ? d.toISOString().slice(0, 7)
      : isoWeekKey(d);
    const b = buckets.get(key) ?? { sum: 0, n: 0 };
    b.sum += s; b.n++;
    buckets.set(key, b);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, b]) => ({ period, label: period, value: b.sum / b.n }));
}

function isoWeekKey(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const fday = (firstThu.getUTCDay() + 6) % 7;
  firstThu.setUTCDate(firstThu.getUTCDate() - fday + 3);
  const week = 1 + Math.round((t.getTime() - firstThu.getTime()) / (7 * 86400000));
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
