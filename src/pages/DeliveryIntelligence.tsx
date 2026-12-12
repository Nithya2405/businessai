import { useEffect, useMemo, useState } from 'react';
import { useDatasets, findTable } from '../lib/store';
import { computeDelivery, type DeliveryResult } from '../lib/delivery';
import { PageHeader, Card, EmptyState } from '../components/ui';
import {
  ComposedChart, Bar, BarChart, Line, PieChart, Pie, Cell, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { Truck, Clock, AlertTriangle, CheckCircle2, Database, MapPin, Store } from 'lucide-react';
import type { ParsedCSV } from '../lib/csv';
import type { DateRange } from '../lib/analytics';

export default function DeliveryIntelligence() {
  const { datasets, getTable } = useDatasets();
  const [range, setRange] = useState<DateRange>({ from: '', to: '' });
  const [result, setResult] = useState<DeliveryResult | null>(null);
  const [tables, setTables] = useState<Record<string, ParsedCSV>>({});
  const [computing, setComputing] = useState(false);

  const ordersMeta = useMemo(() => findTable(datasets, 'olist_orders_dataset'), [datasets]);

  useEffect(() => {
    if (!ordersMeta) { setTables({}); setResult(null); return; }
    let cancelled = false;
    (async () => {
      const wanted = ['olist_orders_dataset', 'olist_order_items_dataset', 'olist_customers_dataset'];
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

  useEffect(() => {
    if (!ordersMeta || !Object.keys(tables).length) { setResult(null); return; }
    setComputing(true);
    const t = setTimeout(() => {
      setResult(computeDelivery(datasets, tables, range));
      setComputing(false);
    }, 30);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, range, datasets, ordersMeta]);

  const kpis = result?.hasData ? [
    { label: 'Delivered Orders', value: result.totalDelivered.toLocaleString(), icon: Truck, cls: 'blue', sub: `${result.unknownEstimate.toLocaleString()} without estimate` },
    { label: 'On-time Rate', value: result.onTimeRate != null ? `${(result.onTimeRate * 100).toFixed(1)}%` : '—', icon: CheckCircle2, cls: 'green', sub: `${result.onTime.toLocaleString()} on time` },
    { label: 'Late Deliveries', value: result.late.toLocaleString(), icon: AlertTriangle, cls: 'red', sub: `${result.onTimeRate != null ? ((1 - result.onTimeRate) * 100).toFixed(1) : '—'}% of estimated` },
    { label: 'Avg Delivery Time', value: result.avgDays != null ? `${result.avgDays.toFixed(1)} days` : '—', icon: Clock, cls: 'amber', sub: `median ${result.medianDays?.toFixed(1) ?? '—'} · p90 ${result.p90Days?.toFixed(1) ?? '—'}` },
  ] : [];

  return (
    <>
      <PageHeader title="Delivery Intelligence" subtitle="Historical delivery analysis from Olist timestamps — delay = delivered_customer_date − estimated_delivery_date." />

      <div className="card card-pad" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 240, fontSize: 12.5, color: 'var(--text-muted)' }}>
          <b style={{ color: 'var(--text)' }}>Definition:</b> a delivery is <b>late</b> when order_delivered_customer_date is after order_estimated_delivery_date; delay days = purchase → delivery. This is historical analysis, not a predictive model — delivery timestamps are never used as prediction features.
        </div>
        <div className="filter-bar">
          <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
          <span style={{ color: 'var(--text-soft)' }}>→</span>
          <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          {(range.from || range.to) && <button className="btn btn-ghost btn-sm" onClick={() => setRange({ from: '', to: '' })}>Clear</button>}
        </div>
      </div>

      {!ordersMeta ? (
        <div className="card"><EmptyState title="No dataset loaded" message="Import olist_orders_dataset.csv (plus customers/order_items for regional and seller breakdowns)." action={<a href="/datasets" className="btn btn-primary"><Database size={15} /> Go to Datasets</a>} /></div>
      ) : computing || !result ? (
        <div className="card"><EmptyState title="Computing…" message="Aggregating delivery timestamps." /></div>
      ) : !result.hasData ? (
        <div className="card"><EmptyState title="No delivered orders" message="No orders with status 'delivered' and valid timestamps in the selected range." /></div>
      ) : (
        <>
          <div className="kpi-grid">
            {kpis.map((k) => (
              <div key={k.label} className={`kpi-card ${k.cls}`}>
                <div className="kpi-label">{k.label}</div>
                <div className="kpi-value">{k.value}</div>
                <div className="kpi-delta flat">{k.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid-main-side" style={{ marginBottom: 16 }}>
            <Card title="Delivery Trend" sub="Average delivery days (bars) and on-time rate (line) by purchase month.">
              <ResponsiveContainer width="100%" height={270}>
                <ComposedChart data={result.monthly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis yAxisId="l" tick={{ fontSize: 11, fill: '#64748b' }} width={36} />
                  <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: '#64748b' }} width={42} tickFormatter={(v: number) => `${v}%`} />
                  <Tooltip formatter={(v: any, n: any) => n === 'avgDays' ? [`${Number(v).toFixed(1)} days`, 'Avg delivery'] : [`${Number(v).toFixed(1)}%`, 'On-time']} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="l" dataKey="avgDays" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={26} name="Avg days" />
                  <Line yAxisId="r" type="monotone" dataKey="onTimePct" stroke="#16a34a" strokeWidth={2.5} dot={false} name="On-time %" />
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
            <Card title="On-time vs Late" sub="Share of estimated deliveries.">
              <ResponsiveContainer width="100%" height={210}>
                <PieChart>
                  <Pie data={[
                    { name: 'On time / early', value: result.onTime },
                    { name: 'Late', value: result.late },
                  ]} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                    <Cell fill="#16a34a" /><Cell fill="#dc2626" />
                  </Pie>
                  <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 16, fontSize: 12, color: 'var(--text-muted)' }}>
                <span><b style={{ color: 'var(--green)' }}>{result.onTime.toLocaleString()}</b> on time</span>
                <span><b style={{ color: 'var(--red)' }}>{result.late.toLocaleString()}</b> late</span>
              </div>
            </Card>
          </div>

          <div className="grid-main-side" style={{ marginBottom: 16 }}>
            <Card title="Delivery Delay Distribution" sub="Days late vs estimated delivery date.">
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={result.delayBuckets} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                  <XAxis dataKey="bucket" tick={{ fontSize: 10.5, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={55} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={46}>
                    {result.delayBuckets.map((b, i) => (
                      <Cell key={i} fill={b.bucket === 'On time / early' ? '#16a34a' : b.bucket.includes('15+') ? '#dc2626' : '#d97706'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>
            <Card title="Late Rate by Customer State" sub="States with ≥200 estimated deliveries, sorted by late rate.">
              {result.byState.length ? (
                <div className="table-wrap" style={{ maxHeight: 260, overflow: 'auto' }}>
                  <table className="data-table" style={{ fontSize: 12.5 }}>
                    <thead><tr><th>State</th><th>Delivered</th><th>Late</th><th>Late rate</th><th>Avg days</th></tr></thead>
                    <tbody>
                      {result.byState.map((s) => (
                        <tr key={s.state}>
                          <td style={{ fontWeight: 700 }}><MapPin size={12} style={{ display: 'inline', marginRight: 4, color: 'var(--accent)' }} />{s.state}</td>
                          <td>{s.delivered.toLocaleString()}</td>
                          <td>{s.late.toLocaleString()}</td>
                          <td><span className={`badge ${s.lateRate > 0.15 ? 'red' : s.lateRate > 0.1 ? 'amber' : 'green'}`}>{(s.lateRate * 100).toFixed(1)}%</span></td>
                          <td>{s.avgDays.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Import customers dataset for state breakdown.</div>}
            </Card>
          </div>

          <div className="grid-2">
            <Card title="Worst-Performing Sellers" sub="Sellers with ≥50 estimated deliveries, by late rate.">
              {result.bySeller.length ? (
                <div className="table-wrap" style={{ maxHeight: 280, overflow: 'auto' }}>
                  <table className="data-table" style={{ fontSize: 12.5 }}>
                    <thead><tr><th>Seller</th><th>Delivered</th><th>Late</th><th>Late rate</th><th>Avg days</th></tr></thead>
                    <tbody>
                      {result.bySeller.map((s) => (
                        <tr key={s.seller}>
                          <td style={{ fontFamily: 'monospace', fontSize: 11.5 }}><Store size={11} style={{ display: 'inline', marginRight: 4 }} />{s.seller.slice(0, 10)}…</td>
                          <td>{s.delivered.toLocaleString()}</td>
                          <td>{s.late.toLocaleString()}</td>
                          <td><span className={`badge ${s.lateRate > 0.2 ? 'red' : s.lateRate > 0.12 ? 'amber' : 'green'}`}>{(s.lateRate * 100).toFixed(1)}%</span></td>
                          <td>{s.avgDays.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Import order_items for seller breakdown.</div>}
            </Card>
            <Card title="Most Delayed Deliveries" sub="Largest gap between actual and estimated delivery.">
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {result.recentLate.slice(0, 10).map((o) => (
                  <div key={o.orderId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid #eef2f8', fontSize: 12 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontFamily: 'monospace', fontSize: 11 }}>{o.orderId.slice(0, 10)}…</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 10.5 }}>{o.state} · seller {o.seller.slice(0, 8)}…</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700, color: 'var(--red)' }}>+{o.delayVsEstimate.toFixed(0)}d vs est</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 10.5 }}>{o.delayDays.toFixed(0)}d total</div>
                    </div>
                  </div>
                ))}
                {result.recentLate.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No late deliveries in range.</div>}
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
