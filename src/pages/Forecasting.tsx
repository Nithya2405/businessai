import { useEffect, useMemo, useState } from 'react';
import { useDatasets, findTable } from '../lib/store';
import { buildSeries, runForecast, type Frequency, type MetricKind, type ForecastOutput } from '../lib/forecast';
import { saveRun, loadRuns, deleteRun, type ForecastRun } from '../lib/runs';
import { PageHeader, Card, EmptyState } from '../components/ui';
import {
  ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';
import { Play, Database, Trash2, AlertTriangle } from 'lucide-react';
import type { ParsedCSV } from '../lib/csv';
import { loadPrefs } from '../lib/prefs';

export default function Forecasting() {
  const { datasets, getTable, loading: storeLoading } = useDatasets();
  const _prefs = loadPrefs();
  const [metric, setMetric] = useState<MetricKind>('orders');
  const [freq, setFreq] = useState<Frequency>(_prefs.defaultFrequency);
  const [horizon, setHorizon] = useState(_prefs.defaultHorizon);
  const [series, setSeries] = useState<ReturnType<typeof buildSeries>>([]);
  const [output, setOutput] = useState<ForecastOutput | null>(null);
  const [runs, setRuns] = useState<ForecastRun[]>([]);
  const [computing, setComputing] = useState(false);

  const ordersMeta = useMemo(() => findTable(datasets, 'olist_orders_dataset'), [datasets]);

  // load tables needed for series
  useEffect(() => {
    if (!ordersMeta) { setSeries([]); return; }
    let cancelled = false;
    (async () => {
      const wanted = ['olist_orders_dataset', 'olist_order_items_dataset'];
      const t: Record<string, ParsedCSV> = {};
      for (const name of wanted) {
        const meta = findTable(datasets, name);
        if (meta) {
          const p = await getTable(meta.id);
          if (p) t[meta.id] = p;
        }
      }
      if (!cancelled) {
        setSeries(buildSeries(datasets, t, metric, freq));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasets, metric, freq]);

  useEffect(() => { setRuns(loadRuns().filter((r): r is ForecastRun => r.kind === 'forecast')); }, [output]);

  const run = () => {
    if (!series.length) return;
    setComputing(true);
    setTimeout(() => {
      const out = runForecast(series, horizon);
      setOutput(out);
      setComputing(false);
      if (!out.insufficientReason) {
        saveRun({
          id: crypto.randomUUID(), kind: 'forecast', ranAt: Date.now(),
          metric: `${metric} · ${freq}ly`, frequency: freq, horizon,
          points: series.length, trainSize: out.metrics.trainSize, testSize: out.metrics.testSize,
          mae: out.metrics.mae, rmse: out.metrics.rmse, mape: out.metrics.mape,
          baselineMae: out.metrics.baselineMae,
          modelBetter: out.metrics.mae < out.metrics.baselineMae,
          output: out,
        });
        setRuns(loadRuns().filter((r): r is ForecastRun => r.kind === 'forecast'));
      }
    }, 50);
  };

  // chart data: historical + test + forecast merged
  const chartData = useMemo(() => {
    if (!output) return [];
    const hist = output.historical.map((p) => ({ label: p.label, historical: p.value, forecast: null as number | null, ciLo: null as number | null, ciHi: null as number | null, actual: null as number | null }));
    // overlay test actuals on last testSize historical points
    const testStart = output.historical.length - output.test.length;
    output.test.forEach((t, i) => {
      const row = hist[testStart + i];
      if (row) row.actual = t.actual;
    });
    const lastLabel = output.historical[output.historical.length - 1]?.label;
    void lastLabel;
    const fc = output.forecast.map((f) => ({
      label: f.label, historical: null, forecast: f.point, ciLo: f.lo, ciHi: f.hi, actual: null,
    }));
    return [...hist, ...fc];
  }, [output]);

  const insufficient = output?.insufficientReason;

  return (
    <>
      <PageHeader title="Forecasting" subtitle="Time-series forecasting with chronological validation — no random splits, no future leakage." />

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="filter-bar">
          <select className="dataset-select" value={metric} onChange={(e) => setMetric(e.target.value as MetricKind)}>
            <option value="orders">Order volume</option>
            <option value="revenue">Revenue (item prices)</option>
          </select>
          <select className="dataset-select" value={freq} onChange={(e) => setFreq(e.target.value as Frequency)}>
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
          </select>
          <select className="dataset-select" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
            {[3, 6, 12, 18].map((h) => <option key={h} value={h}>Horizon: {h} periods</option>)}
          </select>
          <button className="btn btn-primary" onClick={run} disabled={!series.length || computing || storeLoading}>
            <Play size={15} /> {computing ? 'Running…' : 'Run Forecast'}
          </button>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 'auto' }}>
            {series.length ? `${series.length} periods of history` : 'No data — import orders dataset'}
          </span>
        </div>
        {series.length > 0 && series.length < 8 && (
          <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--amber)', display: 'flex', gap: 6, alignItems: 'center' }}>
            <AlertTriangle size={14} /> Limited history ({series.length} periods) — try a coarser frequency.
          </div>
        )}
      </div>

      {!ordersMeta ? (
        <div className="card"><EmptyState title="No dataset loaded" message="Import olist_orders_dataset.csv (and order_items for revenue) to forecast." action={<a href="/datasets" className="btn btn-primary"><Database size={15} /> Go to Datasets</a>} /></div>
      ) : output ? (
        <>
          {insufficient ? (
            <div className="card"><EmptyState title="Forecast unavailable" message={insufficient} /></div>
          ) : (
            <>
              {/* chart */}
              <Card title={`${metric === 'orders' ? 'Order volume' : 'Revenue'} — ${freq}ly`} sub="Blue = full history · green dots = held-out test actuals · purple = forecast · shaded band = 95% interval (residual-based)." style={{ marginBottom: 16 }}>
                <ResponsiveContainer width="100%" height={320}>
                  <ComposedChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={55} tickFormatter={(v: number) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)} />
                    <Tooltip formatter={(v: any, n: any) => v == null ? ['—', ''] : [metric === 'revenue' ? `R$ ${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}` : Number(v).toLocaleString(), n]} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area type="monotone" dataKey="ciHi" stroke="none" fill="#a78bfa" fillOpacity={0.15} name="CI upper" isAnimationActive={false} />
                    <Area type="monotone" dataKey="ciLo" stroke="none" fill="#fff" fillOpacity={1} name="CI lower" isAnimationActive={false} legendType="none" />
                    <Line type="monotone" dataKey="historical" stroke="#2563eb" strokeWidth={2} dot={false} name="History" connectNulls={false} />
                    <Line type="monotone" dataKey="actual" stroke="#16a34a" strokeWidth={0} dot={{ r: 3, fill: '#16a34a' }} name="Test actual" connectNulls={false} />
                    <Line type="monotone" dataKey="forecast" stroke="#7c3aed" strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 3, fill: '#7c3aed' }} name="Forecast" connectNulls={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </Card>

              <div className="grid-main-side" style={{ marginBottom: 16 }}>
                {/* metrics */}
                <Card title="Model Evaluation" sub="Computed on a chronological holdout — last 25% of periods never seen during training.">
                  <div className="table-wrap">
                    <table className="data-table" style={{ fontSize: 13 }}>
                      <thead><tr><th>Metric</th><th>Model</th><th>Baseline (persistence)</th><th>Better?</th></tr></thead>
                      <tbody>
                        <tr><td>MAE</td><td><b>{output.metrics.mae.toFixed(2)}</b></td><td>{output.metrics.baselineMae.toFixed(2)}</td><td>{output.metrics.mae < output.metrics.baselineMae ? <span className="badge green">Yes</span> : <span className="badge red">No</span>}</td></tr>
                        <tr><td>RMSE</td><td><b>{output.metrics.rmse.toFixed(2)}</b></td><td>{output.metrics.baselineRmse.toFixed(2)}</td><td>{output.metrics.rmse < output.metrics.baselineRmse ? <span className="badge green">Yes</span> : <span className="badge red">No</span>}</td></tr>
                        <tr><td>MAPE</td><td><b>{output.metrics.mape != null ? `${output.metrics.mape.toFixed(1)}%` : 'n/a'}</b></td><td>{output.metrics.baselineMape != null ? `${output.metrics.baselineMape.toFixed(1)}%` : 'n/a'}</td><td>{output.metrics.mape != null && output.metrics.baselineMape != null ? (output.metrics.mape < output.metrics.baselineMape ? <span className="badge green">Yes</span> : <span className="badge red">No</span>) : <span className="badge gray">—</span>}</td></tr>
                      </tbody>
                    </table>
                  </div>
                  <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>
                    Train: {output.metrics.trainSize} periods · Test: {output.metrics.testSize} periods · MAPE shown only when no period has a zero value.
                  </div>
                </Card>

                {/* forecast table */}
                <Card title="Forecast Results" sub={`${horizon} periods ahead · 95% interval from residual std.`}>
                  <div className="table-wrap" style={{ maxHeight: 300, overflow: 'auto' }}>
                    <table className="data-table" style={{ fontSize: 12.5 }}>
                      <thead><tr><th>Period</th><th>Forecast</th><th>Lower 95%</th><th>Upper 95%</th></tr></thead>
                      <tbody>
                        {output.forecast.map((f) => (
                          <tr key={f.period}>
                            <td style={{ fontWeight: 600 }}>{f.label}</td>
                            <td><b>{metric === 'revenue' ? `R$ ${f.point.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}` : f.point.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</b></td>
                            <td style={{ color: 'var(--text-muted)' }}>{f.lo.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</td>
                            <td style={{ color: 'var(--text-muted)' }}>{f.hi.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>

              <Card title="Model Information" sub="Method, data handling and limitations.">
                <div style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--text-muted)' }}>
                  <p><b style={{ color: 'var(--text)' }}>Method:</b> {output.model}</p>
                  <p><b style={{ color: 'var(--text)' }}>Split:</b> chronological — first {output.metrics.trainSize} periods train, last {output.metrics.testSize} evaluate. No shuffling.</p>
                  <p><b style={{ color: 'var(--text)' }}>Missing periods:</b> gaps in the date range are filled with value 0 (no activity), not dropped.</p>
                  <p><b style={{ color: 'var(--text)' }}>Limitations:</b> Holt's method captures level + linear trend only; it does not model seasonality or external events. Intervals assume roughly normal residuals and widen with horizon.</p>
                </div>
              </Card>
            </>
          )}
        </>
      ) : (
        <div className="card"><EmptyState title="Ready to forecast" message="Choose a metric, frequency and horizon, then click Run Forecast. Results and evaluation metrics are computed from your imported Olist data and saved to forecast history below." /></div>
      )}

      {/* Forecast history */}
      <Card title="Forecast History" sub="Saved runs from this browser — only genuine model outputs are recorded." style={{ marginTop: 16 }}>
        {runs.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '12px 0' }}>No forecasts run yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table" style={{ fontSize: 12.5 }}>
              <thead><tr><th>Run at</th><th>Metric</th><th>Points</th><th>MAE</th><th>RMSE</th><th>MAPE</th><th>vs Baseline</th><th></th></tr></thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td>{new Date(r.ranAt).toLocaleString()}</td>
                    <td style={{ fontWeight: 600 }}>{r.metric} · +{r.horizon}</td>
                    <td>{r.points}</td>
                    <td>{r.mae.toFixed(2)}</td>
                    <td>{r.rmse.toFixed(2)}</td>
                    <td>{r.mape != null ? `${r.mape.toFixed(1)}%` : 'n/a'}</td>
                    <td>{r.modelBetter ? <span className="badge green">Better</span> : <span className="badge red">Worse</span>}</td>
                    <td><button className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={() => { deleteRun(r.id); setRuns(loadRuns().filter((x): x is ForecastRun => x.kind === 'forecast')); }}><Trash2 size={13} /></button></td>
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
