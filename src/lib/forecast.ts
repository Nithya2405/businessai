import type { DatasetMeta } from './store';
import type { ParsedCSV } from './csv';
import { colIndex } from './analytics';
import { findTable } from './store';

export type Frequency = 'day' | 'week' | 'month';
export type MetricKind = 'orders' | 'revenue';

export interface SeriesPoint { period: string; label: string; value: number }

const periodFmt: Record<Frequency, Intl.DateTimeFormatOptions> = {
  day: { year: 'numeric', month: 'short', day: 'numeric' },
  week: { year: 'numeric', month: 'short', day: 'numeric' },
  month: { year: 'numeric', month: 'short' },
};

function periodKey(d: Date, freq: Frequency): string {
  if (freq === 'day') return d.toISOString().slice(0, 10);
  if (freq === 'month') return d.toISOString().slice(0, 7);
  // ISO week: Thursday of the week determines the year
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const fday = (firstThu.getUTCDay() + 6) % 7;
  firstThu.setUTCDate(firstThu.getUTCDate() - fday + 3);
  const week = 1 + Math.round((t.getTime() - firstThu.getTime()) / (7 * 86400000));
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function periodLabel(key: string, freq: Frequency): string {
  if (freq === 'day') return new Date(key + 'T00:00:00Z').toLocaleDateString('en-US', periodFmt.day);
  if (freq === 'month') {
    const [y, m] = key.split('-');
    return new Date(Date.UTC(+y, +m - 1, 1)).toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
  }
  // week key → label as date range start (Monday)
  const [y, w] = key.split('-W').map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const dow = (jan4.getUTCDay() + 6) % 7;
  const monday = new Date(jan4.getTime() - dow * 86400000 + (w - 1) * 7 * 86400000);
  return `W${w} ${monday.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

/** Build a complete, gap-filled time series for the chosen metric/frequency. */
export function buildSeries(
  datasets: DatasetMeta[],
  tables: Record<string, ParsedCSV>,
  metric: MetricKind,
  freq: Frequency,
): SeriesPoint[] {
  const orders = (() => { const m = findTable(datasets, 'olist_orders_dataset'); return m ? tables[m.id] : null; })();
  if (!orders) return [];

  const oi = {
    id: colIndex(orders.headers, 'order_id'),
    purchase: colIndex(orders.headers, 'order_purchase_timestamp'),
  };
  if (oi.id < 0 || oi.purchase < 0) return [];

  // order_id -> purchase date + revenue
  const orderDate = new Map<string, Date>();
  const revenueByOrder = new Map<string, number>();
  for (const r of orders.rows) {
    const oid = r[oi.id]?.trim();
    const ts = r[oi.purchase];
    if (!oid || !ts) continue;
    const d = new Date(ts.replace(' ', 'T'));
    if (!isNaN(d.getTime())) orderDate.set(oid, d);
  }

  if (metric === 'revenue') {
    const items = (() => { const m = findTable(datasets, 'olist_order_items_dataset'); return m ? tables[m.id] : null; })();
    if (items) {
      const ii = { orderId: colIndex(items.headers, 'order_id'), price: colIndex(items.headers, 'price') };
      if (ii.orderId >= 0 && ii.price >= 0) {
        for (const r of items.rows) {
          const oid = r[ii.orderId]?.trim();
          const p = parseFloat(r[ii.price] ?? '');
          if (!oid || isNaN(p) || !orderDate.has(oid)) continue;
          revenueByOrder.set(oid, (revenueByOrder.get(oid) ?? 0) + p);
        }
      }
    }
  }

  const buckets = new Map<string, number>();
  let minT = Infinity, maxT = -Infinity;
  for (const [oid, d] of orderDate) {
    if (metric === 'revenue' && !revenueByOrder.has(oid)) continue;
    const key = periodKey(d, freq);
    buckets.set(key, (buckets.get(key) ?? 0) + (metric === 'orders' ? 1 : revenueByOrder.get(oid)!));
    const t = d.getTime();
    if (t < minT) minT = t;
    if (t > maxT) maxT = t;
  }
  if (!buckets.size) return [];

  // fill missing periods
  const points: SeriesPoint[] = [];
  const cursor = new Date(minT);
  cursor.setUTCHours(0, 0, 0, 0);
  const end = new Date(maxT);
  while (cursor.getTime() <= end.getTime()) {
    const key = periodKey(cursor, freq);
    if (!points.length || points[points.length - 1].period !== key) {
      points.push({ period: key, label: periodLabel(key, freq), value: buckets.get(key) ?? 0 });
    }
    if (freq === 'day') cursor.setUTCDate(cursor.getUTCDate() + 1);
    else if (freq === 'week') cursor.setUTCDate(cursor.getUTCDate() + 7);
    else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  // ensure last bucket included even if loop ended early
  const lastKey = periodKey(end, freq);
  if (points[points.length - 1]?.period !== lastKey) {
    points.push({ period: lastKey, label: periodLabel(lastKey, freq), value: buckets.get(lastKey) ?? 0 });
  }
  return points;
}

/* ---------- Holt's linear exponential smoothing ---------- */

function holtFit(train: number[], alpha = 0.4, beta = 0.08) {
  const n = train.length;
  let level = train[0];
  let trend = n > 1 ? train[1] - train[0] : 0;
  const fitted: number[] = [level];
  const residuals: number[] = [];
  for (let t = 1; t < n; t++) {
    const prevLevel = level;
    level = alpha * train[t] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    fitted.push(level + trend * 0); // fitted value at t ≈ smoothed level
    residuals.push(train[t] - level);
  }
  const mean = residuals.reduce((s, v) => s + v, 0) / Math.max(1, residuals.length);
  const std = Math.sqrt(residuals.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, residuals.length));
  return { level, trend, std };
}

export interface ForecastOutput {
  historical: SeriesPoint[];
  test: { period: string; label: string; actual: number; predicted: number }[];
  forecast: { period: string; label: string; point: number; lo: number; hi: number }[];
  metrics: {
    mae: number; rmse: number; mape: number | null;
    baselineMae: number; baselineRmse: number; baselineMape: number | null;
    testSize: number; trainSize: number;
  };
  model: string;
  insufficientReason?: string;
}

const MIN_POINTS = 8;
const TEST_RATIO = 0.25;

/** MAPE is only meaningful when every test actual is comfortably non-zero. */
function mapeMeaningful(actuals: number[]): boolean {
  if (!actuals.length || actuals.some((a) => a === 0)) return false;
  const mean = actuals.reduce((s, v) => s + v, 0) / actuals.length;
  const min = Math.min(...actuals.map(Math.abs));
  return mean > 0 && min >= 0.05 * mean;
}

export function runForecast(series: SeriesPoint[], horizon: number): ForecastOutput {
  const n = series.length;
  const empty: ForecastOutput = {
    historical: series, test: [], forecast: [],
    metrics: { mae: NaN, rmse: NaN, mape: null, baselineMae: NaN, baselineRmse: NaN, baselineMape: null, testSize: 0, trainSize: 0 },
    model: "Holt's linear exponential smoothing (α=0.4, β=0.08)",
  };
  if (n < MIN_POINTS) {
    return { ...empty, insufficientReason: `Only ${n} period(s) of history — at least ${MIN_POINTS} are required for a reliable forecast. Import more data or choose a coarser frequency.` };
  }

  const testSize = Math.max(2, Math.floor(n * TEST_RATIO));
  const trainSize = n - testSize;
  if (trainSize < 4) {
    return { ...empty, insufficientReason: 'History too short for a chronological train/test split.' };
  }

  const values = series.map((p) => p.value);
  const train = values.slice(0, trainSize);
  const testActual = values.slice(trainSize);

  // --- model: Holt on train ---
  const { level, trend } = holtFit(train);

  // test predictions (walk forward: refit not needed for honesty? use single fit then extrapolate)
  const test: ForecastOutput['test'] = testActual.map((actual, i) => ({
    period: series[trainSize + i].period,
    label: series[trainSize + i].label,
    actual,
    predicted: Math.max(0, level + trend * (i + 1)),
  }));

  // future forecast: continue from end of FULL series? Honest approach: refit on all data for the future forecast.
  const fullFit = holtFit(values);
  const lastPeriod = series[n - 1];
  const forecast: ForecastOutput['forecast'] = [];
  // generate future period keys by stepping the last period
  for (let h = 1; h <= horizon; h++) {
    const idx = trainSize + (h - 1); // not used; periods generated below
    void idx;
    forecast.push({
      period: `f${h}`,
      label: `+${h}`,
      point: 0, lo: 0, hi: 0,
    });
  }
  // compute period keys for future by advancing from last period
  const futureKeys = advancePeriods(lastPeriod.period, horizon);
  forecast.forEach((f, i) => {
    const point = Math.max(0, fullFit.level + fullFit.trend * (i + 1));
    const margin = 1.96 * fullFit.std * Math.sqrt(i + 1);
    f.period = futureKeys[i];
    f.label = periodLabelFromKey(futureKeys[i]);
    f.point = point;
    f.lo = Math.max(0, point - margin);
    f.hi = point + margin;
  });

  // --- metrics on test ---
  const errs = test.map((t) => t.predicted - t.actual);
  const mae = errs.reduce((s, e) => s + Math.abs(e), 0) / errs.length;
  const rmse = Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / errs.length);
  const mape = mapeMeaningful(testActual)
    ? errs.reduce((s, e, i) => s + Math.abs(e / testActual[i]), 0) / errs.length * 100
    : null;

  // baseline: persistence (last train value) on test
  const lastTrain = train[train.length - 1];
  const bErrs = testActual.map((a) => lastTrain - a);
  const baselineMae = bErrs.reduce((s, e) => s + Math.abs(e), 0) / bErrs.length;
  const baselineRmse = Math.sqrt(bErrs.reduce((s, e) => s + e * e, 0) / bErrs.length);
  const baselineMape = mapeMeaningful(testActual)
    ? bErrs.reduce((s, e, i) => s + Math.abs(e / testActual[i]), 0) / bErrs.length * 100
    : null;

  return {
    historical: series,
    test,
    forecast,
    metrics: { mae, rmse, mape, baselineMae, baselineRmse, baselineMape, testSize, trainSize },
    model: "Holt's linear exponential smoothing (α=0.4, β=0.08), refit on full history for future forecast",
  };
}

// infer freq from period key shape for future labels
function advancePeriods(lastKey: string, count: number): string[] {
  const out: string[] = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(lastKey)) {
    const d = new Date(lastKey + 'T00:00:00Z');
    for (let i = 1; i <= count; i++) {
      const nd = new Date(d.getTime() + i * 86400000);
      out.push(nd.toISOString().slice(0, 10));
    }
  } else if (/^\d{4}-W\d{2}$/.test(lastKey)) {
    const [y, w] = lastKey.split('-W').map(Number);
    for (let i = 1; i <= count; i++) {
      const total = w + i;
      const year = y + Math.floor((total - 1) / 53); // approx; labels only
      const week = ((total - 1) % 53) + 1;
      out.push(`${year}-W${String(week).padStart(2, '0')}`);
    }
  } else {
    const [y, m] = lastKey.split('-').map(Number);
    for (let i = 1; i <= count; i++) {
      const d = new Date(Date.UTC(y, m - 1 + i, 1));
      out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    }
  }
  return out;
}

function periodLabelFromKey(key: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    return new Date(key + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  if (/^\d{4}-W\d{2}$/.test(key)) return key;
  const [y, m] = key.split('-');
  return new Date(Date.UTC(+y, +m - 1, 1)).toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
}
