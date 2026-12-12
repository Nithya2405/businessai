import { useEffect, useState } from 'react';
import { PageHeader, Card, EmptyState } from '../components/ui';
import { loadRuns, type ModelRun } from '../lib/runs';
import { ClipboardCheck, Database, BrainCircuit } from 'lucide-react';

export default function ModelEvaluation() {
  const [models, setModels] = useState<ModelRun[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');

  useEffect(() => {
    const m = loadRuns().filter((r): r is ModelRun => r.kind === 'model');
    setModels(m);
    setSelectedId((cur) => cur || m[0]?.id || '');
  }, []);

  const sel = models.find((m) => m.id === selectedId) ?? models[0];
  const c = sel?.confusion;

  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

  return (
    <>
      <PageHeader title="Model Evaluation" subtitle="Metrics from actual trained models — nothing is shown unless a real run produced it." />

      {models.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No trained models yet"
            message="Train a model on the Explainable AI page to see evaluation metrics here. Forecast and anomaly runs are tracked on their own pages."
            action={<a href="/explainable-ai" className="btn btn-primary"><BrainCircuit size={15} /> Go to Explainable AI</a>}
          />
        </div>
      ) : (
        <>
          <div className="card card-pad" style={{ marginBottom: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)' }}>Model</label>
            <select className="dataset-select" style={{ minWidth: 320 }} value={sel?.id ?? ''} onChange={(e) => setSelectedId(e.target.value)}>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.target} — {new Date(m.ranAt).toLocaleString()} (AUC {m.auc.toFixed(3)})
                </option>
              ))}
            </select>
          </div>

          {sel && (
            <>
              <div className="kpi-grid">
                {[
                  ['Accuracy', pct(sel.accuracy), 'blue'],
                  ['Precision', pct(sel.precision), 'green'],
                  ['Recall', pct(sel.recall), 'amber'],
                  ['F1-Score', sel.f1.toFixed(3), 'purple'],
                  ['AUC-ROC', sel.auc.toFixed(3), 'blue'],
                  ['Log-loss', sel.logLoss.toFixed(4), 'red'],
                ].map(([l, v, cls]) => (
                  <div key={l} className={`kpi-card ${cls}`}>
                    <div className="kpi-label">{l}</div>
                    <div className="kpi-value" style={{ fontSize: 22 }}>{v}</div>
                  </div>
                ))}
              </div>

              <div className="grid-main-side" style={{ marginBottom: 16 }}>
                <Card title="Confusion Matrix" sub={`Threshold ${sel.threshold?.toFixed(2) ?? '—'} · holdout evaluation on ${sel.trainSize.toLocaleString()} samples`}>
                  {c && (
                    <table className="data-table" style={{ fontSize: 13, maxWidth: 380 }}>
                      <thead><tr><th></th><th>Predicted Positive</th><th>Predicted Negative</th><th>Totals</th></tr></thead>
                      <tbody>
                        <tr>
                          <td style={{ fontWeight: 700 }}>Actual Positive</td>
                          <td style={{ background: 'var(--green-soft)', textAlign: 'center', fontWeight: 700 }}>{c.tp.toLocaleString()}</td>
                          <td style={{ background: 'var(--red-soft)', textAlign: 'center', fontWeight: 700 }}>{c.fn.toLocaleString()}</td>
                          <td style={{ textAlign: 'center' }}>{(c.tp + c.fn).toLocaleString()}</td>
                        </tr>
                        <tr>
                          <td style={{ fontWeight: 700 }}>Actual Negative</td>
                          <td style={{ background: 'var(--red-soft)', textAlign: 'center', fontWeight: 700 }}>{c.fp.toLocaleString()}</td>
                          <td style={{ background: 'var(--green-soft)', textAlign: 'center', fontWeight: 700 }}>{c.tn.toLocaleString()}</td>
                          <td style={{ textAlign: 'center' }}>{(c.fp + c.tn).toLocaleString()}</td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                </Card>
                <Card title="Training Information" sub="Model configuration and dataset provenance.">
                  <table className="data-table" style={{ fontSize: 12.5 }}>
                    <tbody>
                      <tr><td style={{ color: 'var(--text-muted)', width: 160 }}>Target</td><td style={{ fontWeight: 600 }}>{sel.target}</td></tr>
                      <tr><td style={{ color: 'var(--text-muted)' }}>Algorithm</td><td>L2-regularized logistic regression (standardized features, 120 epochs)</td></tr>
                      <tr><td style={{ color: 'var(--text-muted)' }}>Features</td><td>{sel.featureCount} (order-placement attributes only)</td></tr>
                      <tr><td style={{ color: 'var(--text-muted)' }}>Training samples</td><td>{sel.trainSize.toLocaleString()}</td></tr>
                      <tr><td style={{ color: 'var(--text-muted)' }}>Positive class</td><td>{sel.positives.toLocaleString()} ({((sel.positives / sel.trainSize) * 100).toFixed(1)}%)</td></tr>
                      <tr><td style={{ color: 'var(--text-muted)' }}>Trained at</td><td>{new Date(sel.ranAt).toLocaleString()}</td></tr>
                      <tr><td style={{ color: 'var(--text-muted)' }}>Data source</td><td>Olist Brazilian E-Commerce (user-imported CSVs)</td></tr>
                      <tr><td style={{ color: 'var(--text-muted)' }}>Evaluation status</td><td><span className="badge green">Completed — holdout split</span></td></tr>
                    </tbody>
                  </table>
                </Card>
              </div>
            </>
          )}

          <Card title="Model History" sub="All classifier runs saved in this browser.">
            <div className="table-wrap">
              <table className="data-table" style={{ fontSize: 12.5 }}>
                <thead><tr><th>Trained at</th><th>Target</th><th>Samples</th><th>Accuracy</th><th>Precision</th><th>Recall</th><th>F1</th><th>AUC</th></tr></thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m.id} style={{ cursor: 'pointer', background: m.id === sel?.id ? '#f0f6ff' : undefined }} onClick={() => setSelectedId(m.id)}>
                      <td>{new Date(m.ranAt).toLocaleString()}</td>
                      <td style={{ fontWeight: 600 }}>{m.target}</td>
                      <td>{m.trainSize.toLocaleString()}</td>
                      <td>{pct(m.accuracy)}</td>
                      <td>{pct(m.precision)}</td>
                      <td>{pct(m.recall)}</td>
                      <td>{m.f1.toFixed(3)}</td>
                      <td>{m.auc.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
      <div style={{ display: 'none' }}><ClipboardCheck size={1} /><Database size={1} /></div>
    </>
  );
}
