import { useEffect, useMemo, useState } from 'react';
import { useDatasets, findTable } from '../lib/store';
import {
  extractSamples, trainLogistic, predictProbability, explainPrediction,
  sampleOrderFeatures, type TargetKind, type TrainedModel,
} from '../lib/model';
import { saveRun, loadRuns, type ModelRun } from '../lib/runs';
import { PageHeader, Card, EmptyState } from '../components/ui';
import {
  BrainCircuit, Play, Database, TrendingUp, TrendingDown, Minus,
  CheckCircle2, XCircle, Info,
} from 'lucide-react';
import type { ParsedCSV } from '../lib/csv';

const TARGET_LABEL: Record<TargetKind, string> = {
  late_delivery: 'Will this order be delivered late?',
  high_review: 'Will this order get a high review (≥4)?',
};

export default function ExplainableAI() {
  const { datasets, getTable } = useDatasets();
  const [target, setTarget] = useState<TargetKind>('late_delivery');
  const [model, setModel] = useState<TrainedModel | null>(null);
  const [trainError, setTrainError] = useState<string | null>(null);
  const [training, setTraining] = useState(false);
  const [tables, setTables] = useState<Record<string, ParsedCSV>>({});
  const [orderChoices, setOrderChoices] = useState<{ orderId: string; features: Record<string, number>; actualLabel: number | null }[]>([]);
  const [selectedOrder, setSelectedOrder] = useState('');
  const [explanation, setExplanation] = useState<ReturnType<typeof explainPrediction> | null>(null);
  const [runs, setRuns] = useState<ModelRun[]>([]);

  const ordersMeta = useMemo(() => findTable(datasets, 'olist_orders_dataset'), [datasets]);

  // load all tables needed for features
  useEffect(() => {
    if (!ordersMeta) { setTables({}); return; }
    let cancelled = false;
    (async () => {
      const wanted = ['olist_orders_dataset', 'olist_order_items_dataset', 'olist_order_payments_dataset', 'olist_order_reviews_dataset', 'olist_products_dataset', 'product_category_name_translation', 'olist_customers_dataset'];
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

  useEffect(() => { setRuns(loadRuns().filter((r): r is ModelRun => r.kind === 'model')); }, [model]);

  const tablesReady = Object.keys(tables).length > 0;

  const train = () => {
    if (!tablesReady) return;
    setTraining(true);
    setTrainError(null);
    setTimeout(() => {
      const { samples, featureSpecs } = extractSamples(datasets, tables, target);
      const featureNames = featureSpecs.map((f) => f.name);
      const res = trainLogistic(samples, featureNames, target);
      if ('error' in res) {
        setTrainError(res.error);
        setModel(null);
      } else {
        setModel(res);
        // sample orders for explanation
        const choices = sampleOrderFeatures(datasets, tables, target, 120);
        setOrderChoices(choices);
        setSelectedOrder(choices[0]?.orderId ?? '');
        setExplanation(null);
        saveRun({
          id: crypto.randomUUID(), kind: 'model', ranAt: Date.now(),
          target: TARGET_LABEL[target], trainSize: res.trainSize, positives: res.positives,
          accuracy: res.metrics.accuracy, precision: res.metrics.precision,
          recall: res.metrics.recall, f1: res.metrics.f1, auc: res.metrics.auc,
          logLoss: res.metrics.logLoss, threshold: res.metrics.threshold, confusion: res.metrics.confusion,
          featureCount: res.featureNames.length, model: res,
        });
        setRuns(loadRuns().filter((r): r is ModelRun => r.kind === 'model'));
      }
      setTraining(false);
    }, 60);
  };

  const explain = () => {
    if (!model || !selectedOrder) return;
    const choice = orderChoices.find((c) => c.orderId === selectedOrder);
    if (!choice) return;
    setExplanation(explainPrediction(model, choice.features));
  };

  const selectedChoice = orderChoices.find((c) => c.orderId === selectedOrder);
  const prob = model && selectedChoice ? predictProbability(model, selectedChoice.features) : null;

  return (
    <>
      <PageHeader title="Explainable AI" subtitle="A logistic-regression model trained in-browser on order-placement features only — delivery outcomes are never inputs." />

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="filter-bar">
          <select className="dataset-select" value={target} onChange={(e) => { setTarget(e.target.value as TargetKind); setModel(null); setExplanation(null); }} style={{ minWidth: 280 }}>
            <option value="late_delivery">{TARGET_LABEL.late_delivery}</option>
            <option value="high_review">{TARGET_LABEL.high_review}</option>
          </select>
          <button className="btn btn-primary" onClick={train} disabled={!tablesReady || training}>
            <Play size={15} /> {training ? 'Training…' : model ? 'Retrain Model' : 'Train & Explain'}
          </button>
          {!tablesReady && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading datasets…</span>}
        </div>
        <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
          <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          Features: promised delivery window, item count/prices, payment installments, purchase time, customer state and top product categories. Standardized logistic regression (L2, 120 epochs) — coefficients double as explanations.
        </div>
      </div>

      {!ordersMeta ? (
        <div className="card"><EmptyState title="No dataset loaded" message="Import the Olist tables to train the explanation model." action={<a href="/datasets" className="btn btn-primary"><Database size={15} /> Go to Datasets</a>} /></div>
      ) : trainError ? (
        <div className="card"><EmptyState title="Training failed" message={trainError} /></div>
      ) : !model ? (
        <div className="card"><EmptyState title="No model trained yet" message="Select a prediction target and click Train & Explain. The model trains on your imported data in this browser — nothing is sent anywhere." /></div>
      ) : (
        <>
          {/* model performance */}
          <div className="grid-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 16, marginBottom: 16 }}>
            {[
              ['Accuracy', `${(model.metrics.accuracy * 100).toFixed(1)}%`],
              ['Precision', `${(model.metrics.precision * 100).toFixed(1)}%`],
              ['Recall', `${(model.metrics.recall * 100).toFixed(1)}%`],
              ['F1 / AUC', `${model.metrics.f1.toFixed(3)} / ${model.metrics.auc.toFixed(3)}`],
            ].map(([l, v]) => (
              <div key={l} className="kpi-card blue">
                <div className="kpi-label">{l}</div>
                <div className="kpi-value" style={{ fontSize: 21 }}>{v}</div>
              </div>
            ))}
          </div>

          <div className="grid-main-side" style={{ marginBottom: 16 }}>
            {/* order picker + explanation */}
            <Card title="Explain a Prediction" sub={`${model.trainSize.toLocaleString()} training orders · ${model.positives.toLocaleString()} positives`}>
              <div className="filter-bar" style={{ marginBottom: 14 }}>
                <select className="dataset-select" style={{ flex: 1, minWidth: 200 }} value={selectedOrder} onChange={(e) => { setSelectedOrder(e.target.value); setExplanation(null); }}>
                  {orderChoices.map((c) => (
                    <option key={c.orderId} value={c.orderId}>
                      {c.orderId.slice(0, 13)}… {c.actualLabel != null ? `(actual: ${c.actualLabel ? 'yes' : 'no'})` : ''}
                    </option>
                  ))}
                </select>
                <button className="btn btn-primary btn-sm" onClick={explain}>Explain</button>
              </div>

              {prob != null && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 5 }}>
                    <span style={{ fontWeight: 600 }}>Predicted probability</span>
                    <b style={{ color: prob > 0.5 ? 'var(--red)' : 'var(--green)' }}>{(prob * 100).toFixed(1)}%</b>
                  </div>
                  <div style={{ height: 10, background: '#eef2f8', borderRadius: 8, overflow: 'hidden' }}>
                    <div style={{ width: `${prob * 100}%`, height: '100%', background: prob > 0.5 ? 'linear-gradient(90deg,#dc2626,#f87171)' : 'linear-gradient(90deg,#16a34a,#4ade80)', borderRadius: 8, transition: 'width 0.4s' }} />
                  </div>
                  {selectedChoice?.actualLabel != null && (
                    <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                      Actual outcome: <b style={{ color: selectedChoice.actualLabel ? 'var(--red)' : 'var(--green)' }}>{selectedChoice.actualLabel ? 'positive' : 'negative'}</b>
                      {((prob > 0.5) === !!selectedChoice.actualLabel) ? ' — prediction correct' : ' — prediction incorrect'}
                    </div>
                  )}
                </div>
              )}

              {explanation ? (
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8, color: 'var(--text-muted)' }}>
                    KEY FACTORS INFLUENCING THIS PREDICTION (log-odds contribution)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {explanation.factors.slice(0, 8).map((f) => {
                      const max = Math.max(...explanation.factors.slice(0, 8).map((x) => Math.abs(x.contribution)), 0.01);
                      const pct = Math.min(100, (Math.abs(f.contribution) / max) * 100);
                      return (
                        <div key={f.feature}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                            <span style={{ fontWeight: 600 }}>{f.label}</span>
                            <span style={{ color: f.direction === 'increases' ? 'var(--red)' : 'var(--green)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 3 }}>
                              {f.direction === 'increases' ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                              {f.contribution >= 0 ? '+' : ''}{f.contribution.toFixed(3)}
                            </span>
                          </div>
                          <div style={{ height: 6, background: '#eef2f8', borderRadius: 6, overflow: 'hidden' }}>
                            <div style={{
                              width: `${pct}%`, height: '100%', borderRadius: 6,
                              background: f.direction === 'increases' ? 'linear-gradient(90deg,#dc2626,#f87171)' : 'linear-gradient(90deg,#16a34a,#4ade80)',
                            }} />
                          </div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-soft)', marginTop: 1 }}>
                            value {typeof f.value === 'number' ? (f.feature.startsWith('cat:') || f.feature.startsWith('state:') ? (f.value ? 'yes' : 'no') : f.value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })) : f.value}
                            {' · '}typical {f.typical.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ marginTop: 12, padding: 10, background: '#f8faff', borderRadius: 10, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                    Explanation: each bar is this order's deviation from the average order on that feature, multiplied by the learned coefficient — i.e., its contribution to the log-odds of the predicted outcome. Red bars push toward a positive prediction; green bars push against it. Baseline (average order) probability: {(explanation.baseline * 100).toFixed(1)}% → this order: {(explanation.probability * 100).toFixed(1)}%.
                  </div>
                </div>
              ) : (
                <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '16px 0', textAlign: 'center' }}>
                  Select an order and click <b>Explain</b> to see which features drove the prediction.
                </div>
              )}
            </Card>

            {/* confusion matrix */}
            <Card title="Confusion Matrix" sub={`Threshold ${model.metrics.threshold.toFixed(2)} (best F1 on holdout) · ${model.trainSize.toLocaleString()} training orders`}>
              <table className="data-table" style={{ fontSize: 12.5, maxWidth: 320 }}>
                <thead><tr><th></th><th>Predicted +</th><th>Predicted −</th></tr></thead>
                <tbody>
                  <tr><td style={{ fontWeight: 700 }}>Actual +</td><td style={{ background: 'var(--green-soft)', textAlign: 'center', fontWeight: 700 }}>{model.metrics.confusion.tp}</td><td style={{ background: 'var(--red-soft)', textAlign: 'center', fontWeight: 700 }}>{model.metrics.confusion.fn}</td></tr>
                  <tr><td style={{ fontWeight: 700 }}>Actual −</td><td style={{ background: 'var(--red-soft)', textAlign: 'center', fontWeight: 700 }}>{model.metrics.confusion.fp}</td><td style={{ background: 'var(--green-soft)', textAlign: 'center', fontWeight: 700 }}>{model.metrics.confusion.tn}</td></tr>
                </tbody>
              </table>
              <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7 }}>
                <p><b style={{ color: 'var(--text)' }}>Log-loss:</b> {model.metrics.logLoss.toFixed(4)}</p>
                <p><b style={{ color: 'var(--text)' }}>Decision threshold:</b> {model.metrics.threshold.toFixed(3)} (chosen to maximize F1 on holdout) · <b>Features:</b> {model.featureNames.length}</p>
                <p style={{ display: 'flex', gap: 6, alignItems: 'center' }}><CheckCircle2 size={13} color="var(--green)" /> TP = correct positive · <XCircle size={13} color="var(--red)" /> FN/FP = errors</p>
              </div>
            </Card>
          </div>

          {/* top factors overall */}
          <Card title="Top Predictive Features" sub="Largest absolute learned coefficients (standardized).">
            <div className="table-wrap">
              <table className="data-table" style={{ fontSize: 12.5 }}>
                <thead><tr><th>Feature</th><th>Coefficient</th><th>Effect</th></tr></thead>
                <tbody>
                  {[...model.featureNames.map((f, j) => ({ f, c: model.coef[j] * model.stds[j] }))]
                    .sort((a, b) => Math.abs(b.c) - Math.abs(a.c)).slice(0, 12)
                    .map(({ f, c }) => (
                      <tr key={f}>
                        <td style={{ fontWeight: 600 }}>{model.featureLabels[f] ?? f}</td>
                        <td style={{ fontFamily: 'monospace' }}>{c >= 0 ? '+' : ''}{c.toFixed(4)}</td>
                        <td><span className={`badge ${c > 0 ? 'red' : 'green'}`}>{c > 0 ? 'increases odds' : 'decreases odds'}</span></td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* model history */}
      <Card title="Model History" sub="Trained models saved in this browser." style={{ marginTop: 16 }}>
        {runs.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '12px 0' }}>No models trained yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table" style={{ fontSize: 12.5 }}>
              <thead><tr><th>Trained at</th><th>Target</th><th>Samples</th><th>Positives</th><th>Accuracy</th><th>F1</th><th>AUC</th></tr></thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td>{new Date(r.ranAt).toLocaleString()}</td>
                    <td style={{ fontWeight: 600 }}>{r.target}</td>
                    <td>{r.trainSize.toLocaleString()}</td>
                    <td>{r.positives.toLocaleString()}</td>
                    <td>{(r.accuracy * 100).toFixed(1)}%</td>
                    <td>{r.f1.toFixed(3)}</td>
                    <td>{r.auc.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div style={{ display: 'none' }}><BrainCircuit size={1} /><Minus size={1} /></div>
    </>
  );
}
