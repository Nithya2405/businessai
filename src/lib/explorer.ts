import type { ParsedCSV } from './csv';

export type ColumnType = 'string' | 'number' | 'integer' | 'date' | 'boolean' | 'empty';

export interface ColumnProfile {
  name: string;
  index: number;
  type: ColumnType;
  missing: number;
  missingPct: number;
  unique: number;
  min?: string | number;
  max?: string | number;
  mean?: number;
  median?: number;
  stddev?: number;
}

export interface DatasetProfile {
  rowCount: number;
  columnCount: number;
  duplicateRows: number;
  columns: ColumnProfile[];
  warnings: string[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}/;
const NUM_RE = /^-?\d+(\.\d+)?$/;

export function detectType(values: string[]): ColumnType {
  let nonEmpty = 0, nums = 0, ints = 0, dates = 0, bools = 0;
  const sample = values.slice(0, 5000);
  for (const v of sample) {
    const s = (v ?? '').trim();
    if (!s) continue;
    nonEmpty++;
    const low = s.toLowerCase();
    if (low === 'true' || low === 'false') { bools++; continue; }
    if (DATE_RE.test(s) && !isNaN(new Date(s.replace(' ', 'T')).getTime())) { dates++; continue; }
    if (NUM_RE.test(s.replace(',', '.'))) {
      nums++;
      if (/^-?\d+$/.test(s)) ints++;
      continue;
    }
  }
  if (nonEmpty === 0) return 'empty';
  if (bools / nonEmpty > 0.9) return 'boolean';
  if (dates / nonEmpty > 0.8) return 'date';
  if (nums / nonEmpty > 0.9) return ints / nonEmpty > 0.9 ? 'integer' : 'number';
  return 'string';
}

/** Profile a parsed table: types, missing values, uniques, numeric summaries, duplicates. */
export function profileTable(table: ParsedCSV): DatasetProfile {
  const { headers, rows } = table;
  const n = rows.length;
  const width = headers.length;

  // duplicate rows (exact match on joined row, sampled fully — O(n) with Set)
  const seen = new Set<string>();
  let duplicates = 0;
  for (const r of rows) {
    const key = r.join('');
    if (seen.has(key)) duplicates++;
    else seen.add(key);
  }

  const columns: ColumnProfile[] = headers.map((name, idx) => {
    const values: string[] = new Array(n);
    let missing = 0;
    const uniques = new Set<string>();
    const nums: number[] = [];
    let minS: string | undefined, maxS: string | undefined;
    let minD = Infinity, maxD = -Infinity;

    for (let i = 0; i < n; i++) {
      const v = rows[i][idx] ?? '';
      values[i] = v;
      const s = v.trim();
      if (!s) { missing++; continue; }
      if (uniques.size < 100000) uniques.add(s);
      if (s < (minS ?? s)) minS = s;
      if (s > (maxS ?? s)) maxS = s;
      const num = parseFloat(s.replace(',', '.'));
      if (!isNaN(num) && NUM_RE.test(s.replace(',', '.'))) nums.push(num);
      const d = new Date(s.replace(' ', 'T')).getTime();
      if (!isNaN(d)) { if (d < minD) minD = d; if (d > maxD) maxD = d; }
    }

    const type = detectType(values);
    const col: ColumnProfile = {
      name, index: idx, type,
      missing, missingPct: n ? (missing / n) * 100 : 0,
      unique: uniques.size < 100000 ? uniques.size : -1, // -1 = >100k uniques (capped)
    };

    if (type === 'number' || type === 'integer') {
      if (nums.length) {
        nums.sort((a, b) => a - b);
        col.min = nums[0]; col.max = nums[nums.length - 1];
        col.mean = nums.reduce((s, v) => s + v, 0) / nums.length;
        col.median = nums[Math.floor(nums.length / 2)];
        const mean = col.mean;
        col.stddev = Math.sqrt(nums.reduce((s, v) => s + (v - mean) ** 2, 0) / nums.length);
      }
    } else if (type === 'date') {
      if (minD !== Infinity) {
        col.min = new Date(minD).toISOString().slice(0, 10);
        col.max = new Date(maxD).toISOString().slice(0, 10);
      }
    } else {
      if (minS !== undefined) { col.min = minS; col.max = maxS; }
    }
    return col;
  });

  const warnings: string[] = [];
  if (duplicates > 0) warnings.push(`${duplicates.toLocaleString()} exact duplicate row(s) detected.`);
  const highMissing = columns.filter((c) => c.missingPct > 50 && c.type !== 'empty');
  if (highMissing.length) warnings.push(`${highMissing.length} column(s) have >50% missing values: ${highMissing.map((c) => c.name).join(', ')}.`);
  const emptyCols = columns.filter((c) => c.type === 'empty');
  if (emptyCols.length) warnings.push(`${emptyCols.length} column(s) are entirely empty: ${emptyCols.map((c) => c.name).join(', ')}.`);

  return { rowCount: n, columnCount: width, duplicateRows: duplicates, columns, warnings };
}

/* ---------- distinct values for filters ---------- */

export function distinctValues(table: ParsedCSV, colName: string, cap = 500): string[] {
  const idx = table.headers.findIndex((h) => h.toLowerCase() === colName.toLowerCase());
  if (idx < 0) return [];
  const set = new Set<string>();
  for (const r of table.rows) {
    const v = (r[idx] ?? '').trim();
    if (v) set.add(v);
    if (set.size >= cap) break;
  }
  return [...set].sort();
}
