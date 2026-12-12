import { useEffect, useState } from 'react';
import { PageHeader, Card } from '../components/ui';
import { loadPrefs, savePrefs, applyDensity, type AppPrefs } from '../lib/prefs';
import { CheckCircle2, Database, BrainCircuit, Info } from 'lucide-react';

function Toggle({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc?: string }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', cursor: 'pointer' }}>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        style={{
          width: 40, height: 22, borderRadius: 20, border: 'none', cursor: 'pointer',
          background: checked ? 'var(--accent)' : '#cbd5e1', position: 'relative', transition: 'background 0.15s', flexShrink: 0,
        }}
        aria-pressed={checked}
      >
        <span style={{
          position: 'absolute', top: 2, left: checked ? 20 : 2, width: 18, height: 18,
          borderRadius: '50%', background: '#fff', transition: 'left 0.15s',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
        }} />
      </button>
      <span>
        <b style={{ display: 'block', fontSize: 13.5 }}>{label}</b>
        {desc && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{desc}</span>}
      </span>
    </label>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%', height: 38, border: '1px solid var(--border)', borderRadius: 9,
  padding: '0 12px', fontFamily: 'inherit', fontSize: 13, color: 'var(--text)', background: '#fff',
};
const lbl: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 };

export default function Settings() {
  const [prefs, setPrefs] = useState<AppPrefs>(loadPrefs);
  const [saved, setSaved] = useState(false);

  const update = (patch: Partial<AppPrefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      savePrefs(next);
      applyDensity(next.density);
      return next;
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  useEffect(() => { applyDensity(prefs.density); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader title="Settings" subtitle="Profile, preferences, dataset and model configuration — stored locally in your browser." />
      {saved && (
        <div className="card card-pad" style={{ marginBottom: 14, borderLeft: '4px solid var(--green)', display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 600, color: 'var(--green)' }}>
          <CheckCircle2 size={16} /> Preferences saved.
        </div>
      )}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Profile */}
        <Card title="Profile" sub="Displayed in the topbar.">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={lbl}>Display name</label>
              <input style={inputStyle} value={prefs.displayName} onChange={(e) => update({ displayName: e.target.value })} />
            </div>
            <div>
              <label style={lbl}>Email</label>
              <input style={inputStyle} type="email" value={prefs.email} onChange={(e) => update({ email: e.target.value })} />
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Authentication is local-only in this build — credentials are never stored or transmitted.
            </div>
          </div>
        </Card>

        {/* Preferences */}
        <Card title="Application Preferences" sub="Affect dashboards across the app.">
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div>
              <label style={lbl}>Density</label>
              <select className="dataset-select" style={{ width: '100%' }} value={prefs.density} onChange={(e) => update({ density: e.target.value as AppPrefs['density'] })}>
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </div>
            <div style={{ marginTop: 8 }}>
              <label style={lbl}>Default forecast frequency</label>
              <select className="dataset-select" style={{ width: '100%' }} value={prefs.defaultFrequency} onChange={(e) => update({ defaultFrequency: e.target.value as AppPrefs['defaultFrequency'] })}>
                <option value="day">Daily</option>
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
              </select>
            </div>
            <div style={{ marginTop: 14 }}>
              <Toggle
                checked={prefs.dataset.autoSelectFirst}
                onChange={(v) => update({ dataset: { ...prefs.dataset, autoSelectFirst: v } })}
                label="Auto-select first dataset"
                desc="Pre-select the first imported dataset in the topbar."
              />
            </div>
          </div>
        </Card>

        {/* Notifications */}
        <Card title="Notifications" sub="Local preferences only — no external delivery in this build.">
          <Toggle checked={prefs.notifications.emailDigest} onChange={(v) => update({ notifications: { ...prefs.notifications, emailDigest: v } })} label="Weekly analytics digest" desc="Email summary of KPIs and anomalies." />
          <Toggle checked={prefs.notifications.anomalyAlerts} onChange={(v) => update({ notifications: { ...prefs.notifications, anomalyAlerts: v } })} label="Anomaly alerts" desc="Notify when detection finds new anomalies." />
          <Toggle checked={prefs.notifications.forecastReady} onChange={(v) => update({ notifications: { ...prefs.notifications, forecastReady: v } })} label="Forecast completion" desc="Notify when a forecast run finishes." />
        </Card>

        {/* Model config */}
        <Card title="Model Configuration" sub="Defaults used by Forecasting and Anomaly Detection.">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={lbl}>Default forecast horizon</label>
              <select className="dataset-select" style={{ width: '100%' }} value={prefs.defaultHorizon} onChange={(e) => update({ defaultHorizon: Number(e.target.value) })}>
                {[3, 6, 12, 18].map((h) => <option key={h} value={h}>{h} periods</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Default anomaly method</label>
              <select className="dataset-select" style={{ width: '100%' }} value={prefs.anomalyMethod} onChange={(e) => update({ anomalyMethod: e.target.value as AppPrefs['anomalyMethod'] })}>
                <option value="iqr">IQR fences</option>
                <option value="zscore">Z-score</option>
                <option value="isolation">Isolation Forest</option>
              </select>
            </div>
            <div>
              <label style={lbl}>Anomaly sensitivity</label>
              <input type="range" min={1} max={3} step={0.5} value={prefs.anomalySensitivity} onChange={(e) => update({ anomalySensitivity: Number(e.target.value) })} style={{ width: '100%' }} />
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{prefs.anomalySensitivity}× (IQR) / threshold</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'center' }}>
              <BrainCircuit size={13} /> Classifier: L2 logistic regression, standardized features, best-F1 threshold — see Explainable AI.
            </div>
          </div>
        </Card>
      </div>

      {/* Dataset prefs + about */}
      <div className="grid-2" style={{ marginTop: 16, alignItems: 'start' }}>
        <Card title="Dataset Preferences" sub="Olist source tables.">
          <table className="data-table" style={{ fontSize: 12.5 }}>
            <tbody>
              <tr><td style={{ color: 'var(--text-muted)', width: 200 }}>Required table</td><td>olist_orders_dataset.csv</td></tr>
              <tr><td style={{ color: 'var(--text-muted)' }}>Recommended</td><td>order_items, order_reviews, products, customers</td></tr>
              <tr><td style={{ color: 'var(--text-muted)' }}>Optional</td><td>sellers, payments, geolocation, category translation</td></tr>
              <tr><td style={{ color: 'var(--text-muted)' }}>Storage</td><td>Browser IndexedDB — data never leaves this device</td></tr>
              <tr><td style={{ color: 'var(--text-muted)' }}>Source</td><td>Kaggle: olistbr/brazilian-ecommerce · CC BY-NC-SA 4.0</td></tr>
            </tbody>
          </table>
        </Card>
        <Card title="About BusinessAI">
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <div className="logo-mark" style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg,#3b82f6,#7c3aed)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 20, flexShrink: 0 }}>B</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7 }}>
              <b style={{ color: 'var(--text)', fontSize: 14 }}>BusinessAI v1.0.0</b><br />
              Predictive AI & Anomaly Detection for Business Operations.<br />
              Built for the Altrusity Innovation selection process.<br />
              <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center', marginTop: 6 }}><Info size={12} /> All analytics run locally — no external APIs or paid services.</span>
            </div>
          </div>
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', fontSize: 11.5, color: 'var(--text-soft)' }}>
            <Database size={11} style={{ display: 'inline', marginRight: 4 }} />
            Dataset: Olist Brazilian E-Commerce Public Dataset — anonymized commercial data, 2016–2018. Historical data, not live operations.
          </div>
        </Card>
      </div>
    </>
  );
}
