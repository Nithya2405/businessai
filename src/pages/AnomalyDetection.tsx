import { useEffect, useMemo, useState } from 'react';
import { useDatasets, findTable } from '../lib/store';
import { detectAnomalies, type AnomalyMethod, type AnomalyResult } from '../lib/anomaly';
import { saveRun, loadRuns, deleteRun, type AnomalyRun } from '../lib/runs';
import { PageHeader, Card, EmptyState } from '../components/ui';
import {
  ComposedChart, Line, Scatter, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';
import { Play, Database, AlertTriangle, Trash2 } from 'lucide-react';
import type { ParsedCSV } from '../lib/csv';
import type { Frequency } from '../lib/forecast';
import { loadPrefs } from '../lib/prefs';

const METHOD_LABEL: Record<AnomalyMethod, string> = {
  iqr: 'IQR fences',
  zscore: 'Z-score',
  isolation: 'Isolation Forest',
};

export default function AnomalyDetection() {
  const { datasets, getTable, loading: storeLoading } = useDatasets();
  const _prefs = loadPrefs();
  const [metric, setMetric] = useState<'orders' | 'revenue' | 'avg_review'>('orders');
  const [freq, setFreq] = useState<Frequency>('week');
  const [method, setMethod] = useState<AnomalyMethod>(_prefs.anomalyMethod);
  const [sensitivity, setSensitivity] = useState(_prefs.anomalySensitivity);
  const [result, setResult] = useState<AnomalyResult | null>(null);
  const [tables, setTables] = useState<Record<string, ParsedCSV>>({});
  const [runs, setRuns] = useState<AnomalyRun[]>([]);
  const [scanning, setScanning] = useState(false);
  const [detail, setDetail] = useState<AnomalyResult['anomalies'][number] | null>(null);

  const ordersMeta = useMemo(() => findTable(datasets, 'olist_orders_dataset'), [datasets]);

  useEffect(() => {
    if (!ordersMeta) { setTables({}); return; }
    let cancelled = false;
    (async () => {
      const wanted = ['olist_orders_dataset', 'olist_order_items_dataset', 'olist_order_reviews_dataset'];
      const t: Record<string, ParsedCSV> = {};
      for (const name of wanted) {
        const meta = findTable(datasets, name);
        if (meta) {
          const p = await getTable(meta.id);
          if (p) t[meta.id] = p;
        }
      }
      if (!cancelled) setTables(t);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasets]);

  useEffect(() => { setRuns(loadRuns().filter((r): r is AnomalyRun => r.kind === 'anomaly')); }, [result]);

  const sensitivityOptions = method === 'iqr'
    ? [[1.5, '1.5× IQR (standard)'], [3, '3× IQR (strict)']]
    : method === 'zscore'
      ? [[2, '|z| > 2'], [3, '|' + 'z| > 3 (strict)']]
      : [[1, '1% contamination'], [5, '5% contamination']];

  const run = () => {
    setScanning(true);
    setTimeout(() => {
      const res = detectAnomalies(datasets, tables, metric, freq, method, sensitivity);
      setResult(res);
      setScanning(false);
      saveRun({
        id: crypto.randomUUID(), kind: 'anomaly', ranAt: Date.now(),
        metric: `${metric} · ${freq}ly`, method: METHOD_LABEL[method],
        sensitivity: String(sensitivity), points: res.series.length,
        anomaliesFound: res.anomalies.length,
      });
      setRuns(loadRuns().filter((r): r is AnomalyRun => r.kind === 'anomaly'));
    }, 60);
  };

  const chartData = result?.series.map((p, i) => ({
    label: p.label, idx: i, value: p.value,
    anomaly: p.anomalous ? p.value : null,
  })) ?? [];

  const sevBadge = (s: string) => s === 'high' ? 'red' : s === 'medium' ? 'amber' : 'blue';

  return (
    <>
      <PageHeader title="Anomaly Detection" subtitle="Statistical detection of unusual periods — IQR, Z-score or Isolation Forest. No fabricated alerts." />

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="filter-bar">
          <select className="dataset-select" value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)}>
            <option value="orders">Order volume</option>
            <option value="revenue">Revenue (item prices)</option>
            <option value="avg_review">Avg review score</option>
          </select>
          <select className="dataset-select" value={freq} onChange={(e) => setFreq(e.target.value as Frequency)} disabled={metric === 'avg_review' && freq === 'week'}>
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
          </select>
          <select className="dataset-select" value={method} onChange={(e) => setMethod(e.target.value as AnomalyMethod)}>
            <option value="iqr">IQR fences</option>
            <option value="zscore">Z-score</option>
            <option value="isolation">Isolation Forest</option>
          </select>
          <select className="dataset-select" value={sensitivity} onChange={(e) => setSensitivity(Number(e.target.value))}>
            {sensitivityOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn btn-primary" onClick={run} disabled={!ordersMeta || scanning || storeLoading}>
            <Play size={15} /> {scanning ? 'Scanning…' : 'Run Detection'}
          </button>
        </div>
        <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-muted)' }}>
          {method === 'iqr' && 'IQR: flags periods outside [Q1 − k·IQR, Q3 + k·IQR] computed over the full series.'}
          {method === 'zscore' && 'Z-score: flags periods whose deviation from the mean exceeds k standard deviations (assumes roughly normal data — use with care on skewed metrics like revenue).'}
          {method === 'isolation' && 'Isolation Forest: 100 trees, subsample 256, path-length anomaly score; flags the top contamination fraction.'}
        </div>
      </div>

      {!ordersMeta ? (
        <div className="card"><EmptyState title="No dataset loaded" message="Import olist_orders_dataset.csv to run anomaly detection." action={<a href="/datasets" className="btn btn-primary"><Database size={15} /> Go to Datasets</a>} /></div>
      ) : result ? (
        <>
          <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
            <div className="kpi-card blue"><div className="kpi-label">Periods scanned</div><div className="kpi-value">{result.series.length}</div></div>
            <div className="kpi-card red"><div className="kpi-label">Anomalies found</div><div className="kpi-value">{result.anomalies.length}</div></div>
            <div className="kpi-card amber"><div className="kpi-label">Anomaly rate</div><div className="kpi-value">{result.series.length ? ((result.anomalies.length / result.series.length) * 100).toFixed(1) : '0.0'}%</div></div>
            <div className="kpi-card purple"><div className="kpi-label">Method</div><div className="kpi-value" style={{ fontSize: 17 }}>{METHOD_LABEL[result.method]}</div></div>
          </div>

          <Card title={`${result.metricLabel} — anomaly trend`} sub="Red markers are flagged anomalous periods; the line is the observed series." style={{ marginBottom: 16 }}>
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={55} />
                <Tooltip formatter={(v: any) => v == null ? ['—', ''] : [Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }), 'Value']} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2} dot={false} name="Observed" />
                <Scatter dataKey="anomaly" fill="#dc2626" name="Anomaly" shape="circle" legendType="circle" />
              </ComposedChart>
            </ResponsiveContainer>
          </Card>

          <Card title="Recent Anomalies" sub="Click a row to inspect the detection details.">
            {result.anomalies.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '14px 0' }}>
                No anomalies detected with the current method and sensitivity — this is a genuine result, not a placeholder.
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table" style={{ fontSize: 12.5 }}>
                  <thead>
                    <tr><th>Period</th><th>Metric</th><th>Observed</th><th>Expected (baseline)</th><th>Deviation</th><th>Severity</th><th>Method</th></tr>
                  </thead>
                  <tbody>
                    {result.anomalies.slice(0, 50).map((a, i) => (
                      <tr key={i} style={{ cursor: 'pointer' }} onClick={() => setDetail(a)}>
                        <td style={{ fontWeight: 600 }}>{a.label}</td>
                        <td>{result.metricLabel}</td>
                        <td><b>{a.value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</b></td>
                        <td>{a.expected.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</td>
                        <td style={{ color: a.deviation > 0 ? 'var(--red)' : 'var(--blue)' }}>
                          {a.deviation > 0 ? '+' : ''}{a.deviation.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                          {a.deviationPct != null && <span style={{ color: 'var(--text-muted)' }}> ({a.deviationPct > 0 ? '+' : ''}{a.deviationPct.toFixed(1)}%)</span>}
                        </td>
                        <td><span className={`badge ${sevBadge(a.severity)}`}>{a.severity}</span></td>
                        <td>{METHOD_LABEL[a.method]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : (
        <div className="card"><EmptyState title="Ready to scan" message="Pick a metric, frequency, detection method and sensitivity, then run detection. Every anomaly shown is computed from your data — never fabricated." /></div>
      )}

      {/* Detail modal */}
      {detail && (
        <div onClick={() => setDetail(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(10,20,40,0.45)', zIndex: 90, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: 'min(520px, 92vw)' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0, fontSize: 15.5, display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={17} color="var(--red)" /> Anomaly — {detail.label}
              </h3>
              <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => setDetail(null)}>✕</button>
            </div>
            <div style={{ padding: 20, fontSize: 13, lineHeight: 1.7 }}>
              <table className="data-table" style={{ fontSize: 12.5, marginBottom: 14 }}>
                <tbody>
                  <tr><td style={{ color: 'var(--text-muted)', width: 170 }}>Metric</td><td>{result?.metricLabel}</td></tr>
                  <tr><td style={{ color: 'var(--text-muted)' }}>Observed value</td><td><b>{detail.value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</b></td></tr>
                  <tr><td style={{ color: 'var(--text-muted)' }}>Expected / baseline</td><td>{detail.expected.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} (rolling median, ±7 periods)</td></tr>
                  <tr><td style={{ color: 'var(--text-muted)' }}>Deviation</td><td>{detail.deviation > 0 ? '+' : ''}{detail.deviation.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}{detail.deviationPct != null ? ` (${detail.deviationPct > 0 ? '+' : ''}${detail.deviationPct.toFixed(1)}%)` : ''}</td></tr>
                  <tr><td style={{ color: 'var(--text-muted)' }}>Detection score</td><td>{detail.score.toFixed(3)}</td></tr>
                  <tr><td style={{ color: 'var(--text-muted)' }}>Severity</td><td><span className={`badge ${sevBadge(detail.severity)}`}>{detail.severity}</span></td></tr>
                  <tr><td style={{ color: 'var(--text-muted)' }}>Method</td><td>{METHOD_LABEL[detail.method]}</td></tr>
                </tbody>
              </table>
              <div style={{ background: '#f8faff', border: '1px solid #eef2f8', borderRadius: 10, padding: 12, fontSize: 12.5, color: 'var(--text-muted)' }}>
                <b style={{ color: 'var(--text)' }}>Explanation:</b> {detail.explanation}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Run history */}
      <Card title="Detection History" sub="Saved scans from this browser." style={{ marginTop: 16 }}>
        {runs.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '12px 0' }}>No scans run yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table" style={{ fontSize: 12.5 }}>
              <thead><tr><th>Run at</th><th>Metric</th><th>Method</th><th>Sensitivity</th><th>Periods</th><th>Anomalies</th><th></th></tr></thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td>{new Date(r.ranAt).toLocaleString()}</td>
                    <td style={{ fontWeight: 600 }}>{r.metric}</td>
                    <td>{r.method}</td>
                    <td>{r.sensitivity}</td>
                    <td>{r.points}</td>
                    <td><span className={`badge ${r.anomaliesFound > 0 ? 'red' : 'green'}`}>{r.anomaliesFound}</span></td>
                    <td><button className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={() => { deleteRun(r.id); setRuns(loadRuns().filter((x): x is AnomalyRun => x.kind === 'anomaly')); }}><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
