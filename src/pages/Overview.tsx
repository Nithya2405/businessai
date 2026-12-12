import { useEffect, useMemo, useState } from 'react';
import { useDatasets, findTable } from '../lib/store';
import { computeOverview, type DateRange, type OverviewData } from '../lib/analytics';
import { PageHeader, Card, EmptyState } from '../components/ui';
import { Link } from 'react-router-dom';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts';
import {
  ShoppingCart, PackageCheck, PackageX, DollarSign, Truck, Star,
  Lightbulb, Database, AlertTriangle,
} from 'lucide-react';

const COLORS = ['#2563eb', '#7c3aed', '#16a34a', '#d97706', '#dc2626', '#0ea5e9', '#ec4899', '#64748b'];

export default function Overview() {
  const { datasets, getTable, loading: storeLoading } = useDatasets();
  const [range, setRange] = useState<DateRange>({ from: '', to: '' });
  const [data, setData] = useState<OverviewData | null>(null);
  const [computing, setComputing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ordersMeta = useMemo(() => findTable(datasets, 'olist_orders_dataset'), [datasets]);

  useEffect(() => {
    if (!ordersMeta) { setData(null); return; }
    let cancelled = false;
    setComputing(true);
    setError(null);
    (async () => {
      try {
        const wanted = ['olist_orders_dataset', 'olist_order_items_dataset', 'olist_order_payments_dataset', 'olist_order_reviews_dataset', 'olist_products_dataset', 'product_category_name_translation'];
        const tables: Record<string, any> = {};
        for (const name of wanted) {
          const meta = findTable(datasets, name);
          if (meta) {
            const t = await getTable(meta.id);
            if (t) tables[meta.id] = t;
          }
        }
        if (cancelled) return;
        setData(computeOverview(datasets, tables, range));
        setLastUpdated(new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to compute analytics.');
      } finally {
        if (!cancelled) setComputing(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasets, range.from, range.to]);

  const kpis = data ? [
    { label: 'Total Orders', value: data.totalOrders.toLocaleString(), icon: ShoppingCart, cls: 'blue', delta: null as string | null },
    { label: 'Delivered Orders', value: data.deliveredOrders.toLocaleString(), icon: PackageCheck, cls: 'green', delta: data.totalOrders ? `${((data.deliveredOrders / data.totalOrders) * 100).toFixed(1)}% of orders` : null },
    { label: 'Cancelled Orders', value: data.cancelledOrders.toLocaleString(), icon: PackageX, cls: 'red', delta: data.totalOrders ? `${((data.cancelledOrders / data.totalOrders) * 100).toFixed(1)}% of orders` : null },
    { label: 'Total Revenue', value: `R$ ${data.totalRevenue.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`, icon: DollarSign, cls: 'purple', delta: 'merchandise (excl. freight)' },
    { label: 'Avg Delivery Time', value: data.avgDeliveryDays != null ? `${data.avgDeliveryDays.toFixed(1)} days` : '—', icon: Truck, cls: 'amber', delta: data.lateDeliveries ? `${data.lateDeliveries.toLocaleString()} late` : 'on-time where estimated' },
    { label: 'Avg Review Score', value: data.avgReviewScore != null ? data.avgReviewScore.toFixed(2) : '—', icon: Star, cls: 'blue', delta: data.avgReviewScore != null ? '/ 5.0' : null },
  ] : [];

  const [lastUpdated, setLastUpdated] = useState(new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }));

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle="BusinessAI dashboard — computed live from your imported Olist data."
      />

      {/* System status */}
      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: 'var(--green)' }}></span>
        System Online · Last Updated: {lastUpdated}
      </div>

      {/* Welcome + filters */}
      <div className="card card-pad" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>Welcome back</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
            {ordersMeta
              ? <>Analyzing <b>{ordersMeta.fileName}</b>{datasets.length > 1 ? ` + ${datasets.length - 1} more table${datasets.length > 2 ? 's' : ''}` : ''} · Olist data is historical (2016–2018), not live.</>
              : 'Import the Olist datasets to activate the dashboard.'}
          </div>
        </div>
        <div className="filter-bar">
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>From</label>
          <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>To</label>
          <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          {(range.from || range.to) && (
            <button className="btn btn-ghost btn-sm" onClick={() => setRange({ from: '', to: '' })}>Clear</button>
          )}
        </div>
      </div>

      {storeLoading || computing ? (
        <div className="card"><EmptyState title="Computing analytics…" message="Reading imported datasets and aggregating metrics. Large files may take a moment." /></div>
      ) : error ? (
        <div className="card"><EmptyState title="Analytics error" message={error} /></div>
      ) : !ordersMeta || !data?.hasOrders ? (
        <div className="card">
          <EmptyState
            title="No dataset loaded yet"
            message="Import the Olist Brazilian E-Commerce CSV files (starting with olist_orders_dataset.csv) to populate KPIs, trends, forecasts and anomaly detection. All metrics are computed from your data — nothing is simulated."
            action={<Link to="/datasets" className="btn btn-primary"><Database size={15} /> Go to Datasets</Link>}
          />
        </div>
      ) : (
        <>
          {/* KPI cards */}
          <div className="kpi-grid">
            {kpis.map((k) => (
              <div key={k.label} className={`kpi-card ${k.cls}`}>
                <div className="kpi-label">{k.label}</div>
                <div className="kpi-value">{k.value}</div>
                {k.delta && <div className="kpi-delta flat">{k.delta}</div>}
              </div>
            ))}
          </div>

          {data.missing.length > 0 && (
            <div className="card card-pad" style={{ marginBottom: 16, borderLeft: '4px solid var(--amber)', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <AlertTriangle size={17} color="var(--amber)" style={{ marginTop: 2, flexShrink: 0 }} />
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Partial data: missing {data.missing.join(', ')} table{data.missing.length > 1 ? 's' : ''}. Related metrics are computed only from available tables.
              </div>
            </div>
          )}

          {/* Trend + status */}
          <div className="grid-main-side" style={{ marginBottom: 16 }}>
            <Card title="Sales & Orders Trend" sub="Monthly orders (bars) and merchandise revenue (line), BRL.">
              {data.monthly.length ? (
                <ResponsiveContainer width="100%" height={280}>
                  <ComposedChart data={data.monthly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} interval="preserveStartEnd" />
                    <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748b' }} width={44} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#64748b' }} width={56}
                      tickFormatter={(v: number) => `R$${(v / 1000).toFixed(0)}k`} />
                    <Tooltip
                      formatter={(v: any, name: any) => name === 'revenue'
                        ? [`R$ ${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`, 'Revenue']
                        : [Number(v).toLocaleString(), 'Orders']}
                    />
                    <Bar yAxisId="left" dataKey="orders" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={26} />
                    <Line yAxisId="right" type="monotone" dataKey="revenue" stroke="#7c3aed" strokeWidth={2.5} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No timestamps in range.</div>}
            </Card>

            <Card title="Order Status" sub="Distribution across all statuses.">
              {data.statusCounts.length ? (
                <>
                  <ResponsiveContainer width="100%" height={210}>
                    <PieChart>
                      <Pie data={data.statusCounts} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                        {data.statusCounts.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 18, fontSize: 12, color: 'var(--text-muted)', marginTop: -8 }}>
                    <span><b style={{ color: 'var(--text)' }}>{data.totalOrders.toLocaleString()}</b> total</span>
                    <span><b style={{ color: 'var(--green)' }}>{data.deliveredOrders.toLocaleString()}</b> delivered</span>
                    <span><b style={{ color: 'var(--red)' }}>{data.cancelledOrders.toLocaleString()}</b> cancelled</span>
                  </div>
                </>
              ) : <div style={{ height: 210, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No data.</div>}
            </Card>
          </div>

          {/* Insights + categories */}
          <div className="grid-main-side" style={{ marginBottom: 16 }}>
            <Card title="Key Insights" sub="Automatically derived from the imported data.">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {data.insights.map((ins, i) => (
                  <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '11px 13px', borderRadius: 10, background: '#f8faff', border: '1px solid #eef2f8' }}>
                    <Lightbulb size={16} color={ins.tone === 'blue' ? '#2563eb' : ins.tone === 'green' ? '#16a34a' : ins.tone === 'amber' ? '#d97706' : ins.tone === 'red' ? '#dc2626' : '#7c3aed'} style={{ marginTop: 2, flexShrink: 0 }} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{ins.title}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5 }}>{ins.detail}</div>
                    </div>
                  </div>
                ))}
                {data.insights.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Not enough data for insights.</div>}
              </div>
            </Card>

            <Card title="Top Product Categories" sub="By merchandise revenue.">
              {data.topCategories.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  {data.topCategories.map((c, i) => {
                    const max = data.topCategories[0].revenue;
                    return (
                      <div key={c.name}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 3 }}>
                          <span style={{ fontWeight: 600 }}>{i + 1}. {c.name}</span>
                          <span style={{ color: 'var(--text-muted)' }}>R$ {c.revenue.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
                        </div>
                        <div style={{ height: 7, background: '#eef2f8', borderRadius: 6, overflow: 'hidden' }}>
                          <div style={{ width: `${(c.revenue / max) * 100}%`, height: '100%', background: i === 0 ? 'linear-gradient(90deg,#2563eb,#60a5fa)' : i === 1 ? 'linear-gradient(90deg,#7c3aed,#a78bfa)' : '#94a3b8', borderRadius: 6 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Import order_items + products to see categories.</div>}
            </Card>
          </div>

          {/* Delivery + recent */}
          <div className="grid-main-side">
            <Card title="Delivery Performance" sub="Average delivery time (days) and on-time rate by purchase month.">
              {data.deliveryByMonth.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <ComposedChart data={data.deliveryByMonth} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis yAxisId="l" tick={{ fontSize: 11, fill: '#64748b' }} width={36} />
                    <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: '#64748b' }} width={40} tickFormatter={(v: number) => `${v}%`} />
                    <Tooltip formatter={(v: any, name: any) => name === 'avgDays' ? [`${Number(v).toFixed(1)} days`, 'Avg delivery'] : [`${Number(v).toFixed(1)}%`, 'On-time']} />
                    <Bar yAxisId="l" dataKey="avgDays" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={24} />
                    <Line yAxisId="r" type="monotone" dataKey="onTime" stroke="#16a34a" strokeWidth={2.5} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : <div style={{ height: 240, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No delivery timestamps available.</div>}
            </Card>

            <Card title="Recent Activity" sub="Latest orders by purchase date.">
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {data.recentOrders.map((o) => (
                  <div key={o.orderId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: '1px solid #eef2f8', fontSize: 12.5 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontFamily: 'monospace', fontSize: 11.5 }}>{o.orderId.slice(0, 8)}…</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{o.customerId ? `cust ${o.customerId.slice(0, 8)}…` : '—'} · {o.date ? new Date(o.date).toLocaleDateString() : 'no date'}</div>
                    </div>
                    {o.revenue != null && <span style={{ fontWeight: 700, color: 'var(--purple)' }}>R$ {o.revenue.toFixed(2)}</span>}
                    <span className={`badge ${o.status === 'delivered' ? 'green' : o.status === 'canceled' ? 'red' : 'blue'}`}>{o.status}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
