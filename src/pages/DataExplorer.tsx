import { useEffect, useMemo, useState } from 'react';
import { useDatasets } from '../lib/store';
import type { ParsedCSV } from '../lib/csv';
import { profileTable, detectType, distinctValues, type DatasetProfile } from '../lib/explorer';
import { monthKey, fmtMonth } from '../lib/analytics';
import { PageHeader, Card, EmptyState } from '../components/ui';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, ScatterChart, Scatter,
} from 'recharts';
import { Search, Table2, BarChart3, Database, ChevronLeft, ChevronRight, ArrowUpDown } from 'lucide-react';

const PAGE_SIZE = 25;
const COLORS = ['#2563eb', '#7c3aed', '#16a34a', '#d97706', '#dc2626', '#0ea5e9', '#ec4899', '#64748b'];
const AGGS = ['count', 'sum', 'avg', 'min', 'max'] as const;
type Agg = typeof AGGS[number];

export default function DataExplorer() {
  const { datasets, getTable, loading } = useDatasets();
  const [tab, setTab] = useState<'table' | 'visual' | 'profile'>('table');
  const [selId, setSelId] = useState<string>('');
  const [table, setTable] = useState<ParsedCSV | null>(null);
  const [loadingTable, setLoadingTable] = useState(false);

  // effective selection: explicit or first dataset
  const effectiveId = selId || datasets[0]?.id || '';

  useEffect(() => {
    if (!effectiveId) { setTable(null); return; }
    let cancelled = false;
    setLoadingTable(true);
    getTable(effectiveId).then((t) => {
      if (!cancelled) { setTable(t); setLoadingTable(false); }
    });
    return () => { cancelled = true; };
  }, [effectiveId, getTable]);

  const meta = datasets.find((d) => d.id === effectiveId);

  return (
    <>
      <PageHeader title="Data Explorer" subtitle="Browse records, visualize columns and profile data quality." />

      {/* Dataset selector + tabs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <select className="dataset-select" value={effectiveId} onChange={(e) => setSelId(e.target.value)} style={{ minWidth: 260 }}>
          {datasets.length === 0 && <option value="">No dataset imported</option>}
          {datasets.map((d) => <option key={d.id} value={d.id}>{d.fileName} ({d.rowCount.toLocaleString()} rows)</option>)}
        </select>
        {meta?.knownTable && <span className="badge blue">{meta.knownTable.replace('olist_', '').replace('_dataset', '')}</span>}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          {([['table', 'Table View', Table2], ['visual', 'Visual Explorer', BarChart3], ['profile', 'Data Profile', Database]] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              className={`btn btn-sm ${tab === k ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab(k)}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>

      {loading || loadingTable ? (
        <div className="card"><EmptyState title="Loading…" message="Reading dataset from storage." /></div>
      ) : !table ? (
        <div className="card"><EmptyState title="No data" message="Import a CSV dataset first, or select a different table." /></div>
      ) : tab === 'table' ? (
        <TableView table={table} metaName={meta?.fileName ?? ''} />
      ) : tab === 'visual' ? (
        <VisualExplorer table={table} />
      ) : (
        <DataProfileTab table={table} />
      )}
    </>
  );
}

/* ================= TABLE VIEW ================= */

const FILTER_COL_CANDIDATES = [
  'order_status', 'seller_id', 'customer_state', 'customer_city',
  'payment_type', 'product_category_name', 'order_status',
];

function TableView({ table, metaName }: { table: ParsedCSV; metaName: string }) {
  const { headers, rows } = table;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>({ from: '', to: '' });

  // detect usable columns
  const lowerHeaders = useMemo(() => headers.map((h) => h.toLowerCase()), [headers]);
  const dateColIdx = lowerHeaders.findIndex((h) =>
    ['order_purchase_timestamp', 'review_creation_date', 'shipping_limit_date', 'order_delivered_customer_date'].includes(h));
  const filterCols = useMemo(() => {
    const out: { name: string; idx: number; values: string[] }[] = [];
    for (const cand of FILTER_COL_CANDIDATES) {
      const idx = lowerHeaders.indexOf(cand);
      if (idx >= 0 && !out.find((o) => o.idx === idx)) {
        out.push({ name: headers[idx], idx, values: distinctValues(table, headers[idx], 200) });
      }
    }
    return out;
  }, [headers, lowerHeaders, table]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (q) {
        const hit = r.some((c) => (c ?? '').toLowerCase().includes(q));
        if (!hit) return false;
      }
      for (const [col, val] of Object.entries(filters)) {
        if (!val) continue;
        const idx = lowerHeaders.indexOf(col.toLowerCase());
        if (idx >= 0 && (r[idx] ?? '').trim() !== val) return false;
      }
      if (dateRange.from || dateRange.to) {
        if (dateColIdx < 0) return true;
        const v = r[dateColIdx] ?? '';
        const d = new Date(v.replace(' ', 'T'));
        if (isNaN(d.getTime())) return false;
        const day = d.toISOString().slice(0, 10);
        if (dateRange.from && day < dateRange.from) return false;
        if (dateRange.to && day > dateRange.to) return false;
      }
      return true;
    });
  }, [rows, search, filters, dateRange, dateColIdx, lowerHeaders]);

  const sorted = useMemo(() => {
    if (sortCol == null) return filtered;
    return [...filtered].sort((a, b) => {
      const av = a[sortCol] ?? '', bv = b[sortCol] ?? '';
      const an = parseFloat(av), bn = parseFloat(bv);
      const cmp = (!isNaN(an) && !isNaN(bn) && av !== '' && bv !== '')
        ? an - bn
        : av.localeCompare(bv);
      return cmp * sortDir;
    });
  }, [filtered, sortCol, sortDir]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pageRows = sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const clearFilters = () => { setSearch(''); setFilters({}); setDateRange({ from: '', to: '' }); setPage(0); };
  const hasFilters = !!(search || dateRange.from || dateRange.to || Object.values(filters).some(Boolean));

  const toggleSort = (i: number) => {
    if (sortCol === i) setSortDir((d) => (d === 1 ? -1 : 1));
    else { setSortCol(i); setSortDir(1); }
  };

  return (
    <Card
      title={`Records — ${metaName}`}
      sub={`${sorted.length.toLocaleString()} of ${rows.length.toLocaleString()} rows match current filters`}
    >
      {/* Filter bar */}
      <div className="filter-bar" style={{ marginBottom: 14 }}>
        <div className="search-box" style={{ maxWidth: 260, flex: '0 1 260px' }}>
          <Search size={15} />
          <input placeholder="Search all columns…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
        </div>
        {dateColIdx >= 0 && (
          <>
            <input type="date" value={dateRange.from} onChange={(e) => { setDateRange({ ...dateRange, from: e.target.value }); setPage(0); }} />
            <span style={{ color: 'var(--text-soft)' }}>→</span>
            <input type="date" value={dateRange.to} onChange={(e) => { setDateRange({ ...dateRange, to: e.target.value }); setPage(0); }} />
          </>
        )}
        {filterCols.map((c) => (
          <select
            key={c.idx}
            className="dataset-select"
            value={filters[c.name] ?? ''}
            onChange={(e) => { setFilters({ ...filters, [c.name]: e.target.value }); setPage(0); }}
            style={{ maxWidth: 170 }}
          >
            <option value="">{c.name}: all</option>
            {c.values.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        ))}
        {hasFilters && <button className="btn btn-ghost btn-sm" onClick={clearFilters}>Clear filters</button>}
      </div>

      <div className="table-wrap" style={{ maxHeight: 560, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
        <table className="data-table" style={{ fontSize: 12.5 }}>
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th key={h} onClick={() => toggleSort(i)} style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
                  {h} {sortCol === i && <span style={{ color: 'var(--accent)' }}>{sortDir === 1 ? '↑' : '↓'}</span>}
                  {sortCol !== i && <ArrowUpDown size={10} style={{ display: 'inline', opacity: 0.4, marginLeft: 3 }} />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r, i) => (
              <tr key={i}>
                {headers.map((_, j) => <td key={j} style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r[j] ?? ''}</td>)}
              </tr>
            ))}
            {pageRows.length === 0 && (
              <tr><td colSpan={headers.length} style={{ textAlign: 'center', padding: 30, color: 'var(--text-muted)' }}>No records match the current filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, fontSize: 12.5, color: 'var(--text-muted)' }}>
        <span>Page {page + 1} of {pageCount.toLocaleString()} · {PAGE_SIZE} rows/page</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn btn-secondary btn-sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            <ChevronLeft size={14} /> Prev
          </button>
          <button className="btn btn-secondary btn-sm" disabled={page >= pageCount - 1} onClick={() => setPage((p) => p + 1)}>
            Next <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </Card>
  );
}

/* ================= VISUAL EXPLORER ================= */

function VisualExplorer({ table }: { table: ParsedCSV }) {
  const { headers, rows } = table;
  const [xCol, setXCol] = useState('');
  const [yCol, setYCol] = useState('');
  const [agg, setAgg] = useState<Agg>('count');
  const [chartType, setChartType] = useState<'bar' | 'line' | 'pie' | 'donut' | 'histogram' | 'scatter'>('bar');

  const types = useMemo(() => headers.map((h) => {
    const idx = headers.indexOf(h);
    const vals = rows.slice(0, 3000).map((r) => r[idx] ?? '');
    return { name: h, type: detectType(vals) };
  }), [headers, rows]);

  const numericCols = types.filter((t) => t.type === 'number' || t.type === 'integer').map((t) => t.name);
  const catCols = types.filter((t) => t.type !== 'number' && t.type !== 'integer').map((t) => t.name);

  const xType = types.find((t) => t.name === xCol)?.type;

  const chartData = useMemo(() => {
    if (!xCol) return [];
    const xi = headers.indexOf(xCol);
    const yi = yCol ? headers.indexOf(yCol) : -1;

    if (chartType === 'scatter') {
      if (yi < 0 || xType === 'number' || xType === 'integer' ? false : true) {
        // x must be numeric for scatter
      }
      const pts: { x: number; y: number }[] = [];
      for (const r of rows.slice(0, 3000)) {
        const x = parseFloat(r[xi] ?? '');
        const y = parseFloat(r[yi] ?? '');
        if (!isNaN(x) && !isNaN(y)) pts.push({ x, y });
        if (pts.length >= 800) break;
      }
      return pts;
    }

    if (chartType === 'histogram') {
      if (xType !== 'number' && xType !== 'integer') return [];
      const vals: number[] = [];
      for (const r of rows) {
        const v = parseFloat(r[xi] ?? '');
        if (!isNaN(v)) vals.push(v);
      }
      if (!vals.length) return [];
      const min = Math.min(...vals), max = Math.max(...vals);
      const bins = 20;
      const w = (max - min) / bins || 1;
      const out: { bin: string; count: number }[] = [];
      for (let i = 0; i < bins; i++) {
        const lo = min + i * w, hi = lo + w;
        out.push({ bin: `${lo.toFixed(1)}–${hi.toFixed(1)}`, count: 0, _lo: lo } as any);
      }
      for (const v of vals) {
        let bi = Math.floor((v - min) / w);
        if (bi >= bins) bi = bins - 1;
        out[bi].count++;
      }
      return out.map(({ bin, count }) => ({ bin, count }));
    }

    // grouped aggregation
    const isDateX = xType === 'date';
    const groups = new Map<string, number[]>();
    for (const r of rows) {
      let key = (r[xi] ?? '').trim() || '(empty)';
      if (isDateX) {
        const mk = monthKey(key);
        key = mk ? fmtMonth(mk) : key.slice(0, 10);
      }
      const yv = yi >= 0 ? parseFloat(r[yi] ?? '') : NaN;
      const arr = groups.get(key) ?? [];
      arr.push(isNaN(yv) ? NaN : yv);
      groups.set(key, arr);
    }
    const aggFn = (vals: number[]) => {
      const valid = vals.filter((v) => !isNaN(v));
      if (agg === 'count') return vals.length;
      if (!valid.length) return 0;
      if (agg === 'sum') return valid.reduce((s, v) => s + v, 0);
      if (agg === 'avg') return valid.reduce((s, v) => s + v, 0) / valid.length;
      if (agg === 'min') return Math.min(...valid);
      return Math.max(...valid);
    };
    return [...groups.entries()]
      .map(([name, vals]) => ({ name, value: aggFn(vals) }))
      .sort((a, b) => isDateX ? a.name.localeCompare(b.name) : b.value - a.value)
      .slice(0, chartType === 'pie' || chartType === 'donut' ? 12 : 30);
  }, [table, xCol, yCol, agg, chartType, headers, rows, xType]);

  const canScatter = xCol && yCol && numericCols.includes(xCol) && numericCols.includes(yCol);

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <Card title="Chart Configuration" sub="Choose columns, aggregation and chart type.">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={lbl}>Chart type</label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['bar', 'line', 'pie', 'donut', 'histogram', 'scatter'] as const).map((t) => (
                <button key={t} className={`btn btn-sm ${chartType === t ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setChartType(t)} disabled={t === 'scatter' && !canScatter}>
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label style={lbl}>X axis{chartType === 'scatter' ? ' (numeric)' : chartType === 'histogram' ? ' (numeric)' : ''}</label>
            <select className="dataset-select" style={{ width: '100%' }} value={xCol} onChange={(e) => setXCol(e.target.value)}>
              <option value="">Select column…</option>
              {headers.map((h) => <option key={h} value={h}>{h} ({types.find(t => t.name === h)?.type})</option>)}
            </select>
          </div>
          {chartType !== 'histogram' && (
            <>
              <div>
                <label style={lbl}>Y axis {chartType === 'scatter' ? '(numeric)' : '(value column — optional)'}</label>
                <select className="dataset-select" style={{ width: '100%' }} value={yCol} onChange={(e) => setYCol(e.target.value)}>
                  <option value="">— count rows —</option>
                  {headers.map((h) => <option key={h} value={h}>{h} ({types.find(t => t.name === h)?.type})</option>)}
                </select>
              </div>
              {chartType !== 'scatter' && (
                <div>
                  <label style={lbl}>Aggregation</label>
                  <select className="dataset-select" style={{ width: '100%' }} value={agg} onChange={(e) => setAgg(e.target.value as Agg)}>
                    {AGGS.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
              )}
            </>
          )}
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {chartData.length.toLocaleString()} data points rendered.
            {chartType === 'histogram' && ' Histogram bins the selected numeric column into 20 equal-width buckets.'}
            {chartType === 'scatter' && ' Scatter plots up to 800 sampled rows (x, y numeric).'}
          </div>
        </div>
      </Card>

      <Card title="Preview" sub={xCol ? `${chartType} of ${xCol}${yCol ? ` × ${yCol}` : ''}` : 'Pick an X column to render.'}>
        {!xCol ? (
          <div style={{ height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>Select a column to begin.</div>
        ) : chartData.length === 0 ? (
          <div style={{ height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>No plottable data for this configuration.</div>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            {chartType === 'scatter' ? (
              <ScatterChart margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                <XAxis dataKey="x" type="number" tick={{ fontSize: 11, fill: '#64748b' }} name={xCol} />
                <YAxis dataKey="y" type="number" tick={{ fontSize: 11, fill: '#64748b' }} name={yCol} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                <Scatter data={chartData as any} fill="#2563eb" />
              </ScatterChart>
            ) : chartType === 'pie' || chartType === 'donut' ? (
              <PieChart>
                <Pie data={chartData as any} dataKey="value" nameKey="name" innerRadius={chartType === 'donut' ? 55 : 0} outerRadius={100} paddingAngle={2}>
                  {(chartData as any[]).map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            ) : chartType === 'line' ? (
              <LineChart data={chartData as any} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={50} />
                <Tooltip /><Line type="monotone" dataKey="value" stroke="#7c3aed" strokeWidth={2.5} dot={false} />
              </LineChart>
            ) : (
              <BarChart data={chartData as any} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                <XAxis dataKey={chartType === 'histogram' ? 'bin' : 'name'} tick={{ fontSize: 10, fill: '#64748b' }} interval="preserveStartEnd" angle={chartType === 'histogram' ? -35 : 0} textAnchor={chartType === 'histogram' ? 'end' : 'middle'} height={chartType === 'histogram' ? 60 : 30} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={50} />
                <Tooltip />
                <Bar dataKey="value" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            )}
          </ResponsiveContainer>
        )}
      </Card>
      <div style={{ display: 'none' }}>{catCols.length}{numericCols.length}</div>
    </div>
  );
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 };

/* ================= DATA PROFILE ================= */

function DataProfileTab({ table }: { table: ParsedCSV }) {
  const [profile, setProfile] = useState<DatasetProfile | null>(null);
  const [computing, setComputing] = useState(false);

  useEffect(() => {
    setComputing(true);
    // defer so UI can paint loading state
    const t = setTimeout(() => {
      setProfile(profileTable(table));
      setComputing(false);
    }, 30);
    return () => clearTimeout(t);
  }, [table]);

  if (computing || !profile) {
    return <div className="card"><EmptyState title="Profiling data…" message="Computing column statistics." /></div>;
  }

  return (
    <>
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        {[
          ['Rows', profile.rowCount.toLocaleString()],
          ['Columns', profile.columnCount],
          ['Duplicate rows', profile.duplicateRows.toLocaleString()],
          ['Data-quality warnings', profile.warnings.length],
        ].map(([l, v]) => (
          <div key={l} className="kpi-card blue">
            <div className="kpi-label">{l}</div>
            <div className="kpi-value" style={{ fontSize: 22 }}>{v}</div>
          </div>
        ))}
      </div>

      {profile.warnings.length > 0 && (
        <Card title="Data-Quality Warnings" style={{ marginBottom: 16 }}>
          {profile.warnings.map((w, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, fontSize: 13, color: 'var(--amber)', padding: '4px 0' }}>• {w}</div>
          ))}
        </Card>
      )}

      <Card title="Column Profiles" sub="Detected types, missing values, uniques and summaries.">
        <div className="table-wrap">
          <table className="data-table" style={{ fontSize: 12.5 }}>
            <thead>
              <tr>
                <th>Column</th><th>Type</th><th>Missing</th><th>Missing %</th><th>Unique</th>
                <th>Min</th><th>Max</th><th>Mean</th><th>Median</th><th>Std Dev</th>
              </tr>
            </thead>
            <tbody>
              {profile.columns.map((c) => (
                <tr key={c.name}>
                  <td style={{ fontWeight: 600 }}>{c.name}</td>
                  <td><span className={`badge ${c.type === 'number' || c.type === 'integer' ? 'blue' : c.type === 'date' ? 'purple' : 'gray'}`}>{c.type}</span></td>
                  <td>{c.missing.toLocaleString()}</td>
                  <td>{c.missingPct.toFixed(1)}%</td>
                  <td>{c.unique < 0 ? '>100k' : c.unique.toLocaleString()}</td>
                  <td>{c.min !== undefined ? String(c.min).slice(0, 22) : '—'}</td>
                  <td>{c.max !== undefined ? String(c.max).slice(0, 22) : '—'}</td>
                  <td>{c.mean !== undefined ? c.mean.toFixed(2) : '—'}</td>
                  <td>{c.median !== undefined ? (typeof c.median === 'number' ? c.median.toFixed(2) : c.median) : '—'}</td>
                  <td>{c.stddev !== undefined ? c.stddev.toFixed(2) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
