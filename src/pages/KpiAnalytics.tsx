import { useEffect, useMemo, useState } from 'react';
import { useDatasets, findTable } from '../lib/store';
import { computeKpis, orderStatuses, type KpiFilters, type KpiResult } from '../lib/kpi';
import { PageHeader, Card, EmptyState } from '../components/ui';
import {
  ComposedChart, Bar, BarChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts';
import {
  ShoppingCart, PackageCheck, PackageX, DollarSign, Calculator,
  Truck, Percent, Star, Database, Info,
} from 'lucide-react';
import type { ParsedCSV } from '../lib/csv';

const COLORS = ['#2563eb', '#7c3aed', '#16a34a', '#d97706', '#dc2626', '#0ea5e9', '#ec4899', '#64748b'];

const DEFINITIONS: { name: string; formula: string }[] = [
  { name: 'Total Orders', formula: 'COUNT(DISTINCT order_id) in olist_orders_dataset' },
  { name: 'Delivered Orders', formula: 'COUNT of orders where order_status = \'delivered\'' },
  { name: 'Cancelled Orders', formula: 'COUNT of orders where order_status = \'canceled\'' },
  { name: 'Item Revenue', formula: 'SUM(order_items.price) — merchandise only, excludes freight' },
  { name: 'Average Order Value', formula: 'Item Revenue ÷ orders having ≥1 item (eligible orders)' },
  { name: 'Average Delivery Time', formula: 'AVG(order_delivered_customer_date − order_purchase_timestamp) for delivered orders, 0–365 days' },
  { name: 'On-time Delivery Rate', formula: 'delivered on/before order_estimated_delivery_date ÷ delivered orders with an estimate' },
  { name: 'Average Review Score', formula: 'AVG(review_score) across olist_order_reviews_dataset' },
];

export default function KpiAnalytics() {
  const { datasets, getTable } = useDatasets();
  const [filters, setFilters] = useState<KpiFilters>({ range: { from: '', to: '' }, statuses: [], category: '', seller: '' });
  const [tables, setTables] = useState<Record<string, ParsedCSV>>({});
  const [result, setResult] = useState<KpiResult | null>(null);
  const [computing, setComputing] = useState(false);
  const [showDefs, setShowDefs] = useState(false);

  const ordersMeta = useMemo(() => findTable(datasets, 'olist_orders_dataset'), [datasets]);

  // load required tables once per dataset change
  useEffect(() => {
    if (!ordersMeta) { setTables({}); setResult(null); return; }
    let cancelled = false;
    (async () => {
      const wanted = ['olist_orders_dataset', 'olist_order_items_dataset', 'olist_order_reviews_dataset', 'olist_products_dataset', 'product_category_name_translation'];
      const t: Record<string, ParsedCSV> = {};
      for (const name of wanted) {
        const meta = findTable(datasets, name);
        if (meta) {
          const parsed = await getTable(meta.id);
          if (parsed) t[meta.id] = parsed;
        }
      }
      if (!cancelled) setTables(t);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasets]);

  // recompute on tables/filters change
  useEffect(() => {
    if (!ordersMeta || Object.keys(tables).length === 0) { setResult(null); return; }
    setComputing(true);
    const t = setTimeout(() => {
      setResult(computeKpis(datasets, tables, filters));
      setComputing(false);
    }, 30);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, filters, datasets, ordersMeta]);

  const ordersTable = ordersMeta ? tables[ordersMeta.id] : null;
  const statuses = useMemo(() => orderStatuses(ordersTable), [ordersTable]);
  const categories = useMemo(() => {
    if (!result) return [];
    return result.categories.map((c) => c.name);
  }, [result]);
  const sellers = useMemo(() => result?.sellers.map((s) => s.name) ?? [], [result]);

  const toggleStatus = (s: string) => {
    setFilters((f) => ({
      ...f,
      statuses: f.statuses.includes(s) ? f.statuses.filter((x) => x !== s) : [...f.statuses, s],
    }));
  };

  const kpis = result ? [
    { label: 'Total Orders', value: result.totalOrders.toLocaleString(), icon: ShoppingCart, cls: 'blue' },
    { label: 'Delivered Orders', value: result.deliveredOrders.toLocaleString(), icon: PackageCheck, cls: 'green' },
    { label: 'Cancelled Orders', value: result.cancelledOrders.toLocaleString(), icon: PackageX, cls: 'red' },
    { label: 'Total Item Revenue', value: `R$ ${result.itemRevenue.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`, icon: DollarSign, cls: 'purple' },
    { label: 'Avg Order Value', value: result.avgOrderValue != null ? `R$ ${result.avgOrderValue.toFixed(2)}` : '—', icon: Calculator, cls: 'blue' },
    { label: 'Avg Delivery Time', value: result.avgDeliveryDays != null ? `${result.avgDeliveryDays.toFixed(1)} days` : '—', icon: Truck, cls: 'amber' },
    { label: 'On-time Delivery Rate', value: result.onTimeRate != null ? `${(result.onTimeRate * 100).toFixed(1)}%` : '—', icon: Percent, cls: 'green' },
    { label: 'Avg Review Score', value: result.avgReviewScore != null ? result.avgReviewScore.toFixed(2) : '—', icon: Star, cls: 'purple' },
  ] : [];

  const hasData = !!ordersMeta && Object.keys(tables).length > 0;

  return (
    <>
      <PageHeader
        title="KPI Analytics"
        subtitle="Documented KPI formulas computed from imported Olist data. Freight, item prices and payment totals are tracked separately."
      />

      {/* Filters */}
      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="filter-bar">
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>From</label>
          <input type="date" value={filters.range.from} onChange={(e) => setFilters({ ...filters, range: { ...filters.range, from: e.target.value } })} />
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>To</label>
          <input type="date" value={filters.range.to} onChange={(e) => setFilters({ ...filters, range: { ...filters.range, to: e.target.value } })} />
          <select className="dataset-select" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} style={{ maxWidth: 200 }}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="dataset-select" value={filters.seller} onChange={(e) => setFilters({ ...filters, seller: e.target.value })} style={{ maxWidth: 200 }}>
            <option value="">All sellers</option>
            {sellers.map((s) => <option key={s} value={s}>{s.slice(0, 12)}…</option>)}
          </select>
          {(filters.range.from || filters.range.to || filters.statuses.length || filters.category || filters.seller) && (
            <button className="btn btn-ghost btn-sm" onClick={() => setFilters({ range: { from: '', to: '' }, statuses: [], category: '', seller: '' })}>Clear</button>
          )}
          <button className="btn btn-secondary btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setShowDefs((v) => !v)}>
            <Info size={14} /> KPI Definitions
          </button>
        </div>
        {/* status multi-select */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          {statuses.map((s) => (
            <button
              key={s}
              className={`badge ${filters.statuses.includes(s) ? 'blue' : 'gray'}`}
              style={{ cursor: 'pointer', border: 'none', fontSize: 11.5 }}
              onClick={() => toggleStatus(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {showDefs && (
        <Card title="KPI Definitions" sub="Exact formulas used — keep freight, item prices and payment totals separate." style={{ marginBottom: 16 }}>
          <div className="table-wrap">
            <table className="data-table" style={{ fontSize: 12.5 }}>
              <thead><tr><th>KPI</th><th>Formula</th></tr></thead>
              <tbody>
                {DEFINITIONS.map((d) => (
                  <tr key={d.name}><td style={{ fontWeight: 600, width: 220 }}>{d.name}</td><td style={{ fontFamily: 'monospace', fontSize: 11.5, color: 'var(--text-muted)' }}>{d.formula}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {!hasData ? (
        <div className="card">
          <EmptyState
            title="No dataset loaded"
            message="Import olist_orders_dataset.csv (and order_items, reviews, products for full KPIs) to activate analytics."
            action={<a href="/datasets" className="btn btn-primary"><Database size={15} /> Go to Datasets</a>}
          />
        </div>
      ) : computing || !result ? (
        <div className="card"><EmptyState title="Computing KPIs…" message="Aggregating filtered data." /></div>
      ) : (
        <>
          {result.appliedFilters.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              {result.appliedFilters.map((f) => (
                <span key={f.label} className="badge purple">{f.label}: {f.value}</span>
              ))}
            </div>
          )}

          <div className="kpi-grid">
            {kpis.map((k) => (
              <div key={k.label} className={`kpi-card ${k.cls}`}>
                <div className="kpi-label">{k.label}</div>
                <div className="kpi-value">{k.value}</div>
              </div>
            ))}
          </div>

          {/* Trends */}
          <div className="grid-main-side" style={{ marginBottom: 16 }}>
            <Card title="Revenue Trend" sub="Monthly merchandise revenue (item prices, excl. freight), BRL.">
              <ResponsiveContainer width="100%" height={250}>
                <ComposedChart data={result.monthly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={60} tickFormatter={(v: number) => `R$${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: any) => [`R$ ${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`, 'Revenue']} />
                  <Bar dataKey="revenue" fill="#7c3aed" radius={[4, 4, 0, 0]} maxBarSize={30} />
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
            <Card title="Orders Trend" sub="Monthly order count with delivered/cancelled breakdown.">
              <ResponsiveContainer width="100%" height={250}>
                <ComposedChart data={result.monthly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={44} />
                  <Tooltip />
                  <Bar dataKey="orders" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={30} name="Orders" />
                  <Line type="monotone" dataKey="delivered" stroke="#16a34a" strokeWidth={2} dot={false} name="Delivered" />
                  <Line type="monotone" dataKey="cancelled" stroke="#dc2626" strokeWidth={2} dot={false} name="Cancelled" />
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
          </div>

          <div className="grid-main-side" style={{ marginBottom: 16 }}>
            <Card title="Category Performance" sub="Revenue and order count by product category (top 10).">
              {result.categories.length ? (
                <ResponsiveContainer width="100%" height={Math.max(220, result.categories.length * 34)}>
                  <BarChart data={result.categories} layout="vertical" margin={{ top: 4, right: 30, bottom: 0, left: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v: number) => `R$${(v / 1000).toFixed(0)}k`} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 10.5, fill: '#475569' }} width={150} />
                    <Tooltip formatter={(v: any, n: any) => n === 'revenue' ? [`R$ ${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`, 'Revenue'] : [v, 'Orders']} />
                    <Bar dataKey="revenue" fill="#2563eb" radius={[0, 4, 4, 0]} name="Revenue" />
                  </BarChart>
                </ResponsiveContainer>
              ) : <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}>Import products/order_items for category analytics.</div>}
            </Card>
            <Card title="Order Status Distribution" sub="All statuses in the filtered set.">
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie data={result.statusDist} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={3}>
                    {result.statusDist.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </Card>
          </div>

          <div className="grid-2">
            <Card title="Monthly Comparison" sub="Delivered vs cancelled orders per month.">
              <ResponsiveContainer width="100%" height={240}>
                <ComposedChart data={result.monthly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={44} />
                  <Tooltip />
                  <Bar dataKey="delivered" stackId="a" fill="#16a34a" radius={[0, 0, 0, 0]} name="Delivered" />
                  <Bar dataKey="cancelled" stackId="a" fill="#dc2626" radius={[4, 4, 0, 0]} name="Cancelled" />
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
            <Card title="Delivery Performance" sub="Avg delivery days and on-time % by month.">
              <ResponsiveContainer width="100%" height={240}>
                <ComposedChart data={result.deliveryMonthly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis yAxisId="l" tick={{ fontSize: 11, fill: '#64748b' }} width={36} />
                  <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: '#64748b' }} width={40} tickFormatter={(v: number) => `${v}%`} />
                  <Tooltip formatter={(v: any, n: any) => n === 'avgDays' ? [`${Number(v).toFixed(1)} days`, 'Avg delivery'] : [`${Number(v).toFixed(1)}%`, 'On-time']} />
                  <Bar yAxisId="l" dataKey="avgDays" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={24} name="Avg days" />
                  <Line yAxisId="r" type="monotone" dataKey="onTimePct" stroke="#16a34a" strokeWidth={2.5} dot={false} name="On-time %" />
                </ComposedChart>
              </ResponsiveContainer>
            </Card>
          </div>

          {result.sellers.length > 0 && (
            <Card title="Top Sellers" sub="By attributed revenue (orders split evenly across a seller's items)." style={{ marginTop: 16 }}>
              <div className="table-wrap">
                <table className="data-table" style={{ fontSize: 12.5 }}>
                  <thead><tr><th>Seller ID</th><th>Orders</th><th>Revenue</th></tr></thead>
                  <tbody>
                    {result.sellers.map((s) => (
                      <tr key={s.name}>
                        <td style={{ fontFamily: 'monospace', fontSize: 11.5 }}>{s.name.slice(0, 12)}…</td>
                        <td>{s.orders.toLocaleString()}</td>
                        <td style={{ fontWeight: 700, color: 'var(--purple)' }}>R$ {s.revenue.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  );
}
