import { useEffect, useMemo, useState } from 'react';
import { useDatasets, findTable } from '../lib/store';
import {
  generateRecommendations, loadRecStatuses, setRecStatus,
  categoryLabel, type Recommendation, type RecStatus,
} from '../lib/recommendations';
import { PageHeader, Card, EmptyState } from '../components/ui';
import { Lightbulb, Database, CheckCircle2, EyeOff, RotateCcw } from 'lucide-react';
import type { ParsedCSV } from '../lib/csv';

const PRIO_BADGE: Record<string, string> = { high: 'red', medium: 'amber', low: 'blue' };
const CAT_BADGE: Record<string, string> = {
  delivery: 'blue', seller: 'purple', category: 'green',
  customer: 'amber', cancellation: 'red', revenue: 'purple',
};

export default function Recommendations() {
  const { datasets, getTable } = useDatasets();
  const [tables, setTables] = useState<Record<string, ParsedCSV>>({});
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [statuses, setStatuses] = useState<Record<string, RecStatus>>(loadRecStatuses());
  const [computing, setComputing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'new' | 'acknowledged' | 'dismissed'>('all');

  const ordersMeta = useMemo(() => datasets.find((d) => d.knownTable === 'olist_orders_dataset' || d.fileName === 'olist_orders_dataset.csv'), [datasets]);

  useEffect(() => {
    if (!ordersMeta) { setTables({}); setRecs([]); return; }
    let cancelled = false;
    (async () => {
      const wanted = ['olist_orders_dataset', 'olist_order_items_dataset', 'olist_order_reviews_dataset', 'olist_products_dataset', 'product_category_name_translation', 'olist_customers_dataset'];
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
    if (!ordersMeta || !Object.keys(tables).length) { setRecs([]); return; }
    setComputing(true);
    const t = setTimeout(() => {
      setRecs(generateRecommendations(datasets, tables));
      setComputing(false);
    }, 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, datasets, ordersMeta]);

  const updateStatus = (id: string, s: RecStatus) => {
    setRecStatus(id, s);
    setStatuses(loadRecStatuses());
  };

  const visible = recs.filter((r) => {
    const s = statuses[r.id] ?? 'new';
    return filter === 'all' ? s !== 'dismissed' : s === filter;
  });
  const counts = {
    new: recs.filter((r) => (statuses[r.id] ?? 'new') === 'new').length,
    acknowledged: recs.filter((r) => statuses[r.id] === 'acknowledged').length,
    dismissed: recs.filter((r) => statuses[r.id] === 'dismissed').length,
  };

  return (
    <>
      <PageHeader title="Recommendations" subtitle="Actions generated from measured findings — every recommendation cites its evidence." />

      {!ordersMeta ? (
        <div className="card"><EmptyState title="No dataset loaded" message="Import the Olist tables to generate evidence-based recommendations." action={<a href="/datasets" className="btn btn-primary"><Database size={15} /> Go to Datasets</a>} /></div>
      ) : computing ? (
        <div className="card"><EmptyState title="Analyzing…" message="Computing KPIs and delivery metrics to derive recommendations." /></div>
      ) : recs.length === 0 ? (
        <div className="card"><EmptyState title="No recommendations" message="All monitored metrics are within healthy ranges — no evidence-based actions to suggest right now." /></div>
      ) : (
        <>
          <div className="filter-bar" style={{ marginBottom: 16 }}>
            {(['all', 'new', 'acknowledged', 'dismissed'] as const).map((f) => (
              <button key={f} className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter(f)}>
                {f === 'all' ? `All (${recs.length - counts.dismissed})` : `${f} (${counts[f]})`}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {visible.map((r) => {
              const s = statuses[r.id] ?? 'new';
              return (
                <Card key={r.id}>
                  <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                    <div style={{
                      width: 42, height: 42, borderRadius: 12, flexShrink: 0,
                      background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Lightbulb size={19} color="var(--accent)" />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                        <span className={`badge ${CAT_BADGE[r.category]}`}>{categoryLabel(r.category)}</span>
                        <span className={`badge ${PRIO_BADGE[r.priority]}`}>{r.priority} priority</span>
                        {s === 'acknowledged' && <span className="badge green"><CheckCircle2 size={11} /> acknowledged</span>}
                        {s === 'dismissed' && <span className="badge gray"><EyeOff size={11} /> dismissed</span>}
                      </div>
                      <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>{r.title}</h3>
                      <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>{r.explanation}</p>
                      <div style={{ background: '#f8faff', border: '1px solid #eef2f8', borderRadius: 10, padding: '10px 14px', marginBottom: 10 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-soft)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 5 }}>Supporting evidence</div>
                        {r.evidence.map((e, i) => (
                          <div key={i} style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '2px 0' }}>• {e}</div>
                        ))}
                      </div>
                      <div style={{ fontSize: 13 }}>
                        <b>Suggested action:</b> <span style={{ color: 'var(--text-muted)' }}>{r.action}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                      {s !== 'acknowledged' && s !== 'dismissed' && (
                        <button className="btn btn-secondary btn-sm" onClick={() => updateStatus(r.id, 'acknowledged')}>
                          <CheckCircle2 size={13} /> Acknowledge
                        </button>
                      )}
                      {s === 'acknowledged' && (
                        <button className="btn btn-ghost btn-sm" onClick={() => updateStatus(r.id, 'new')}>
                          <RotateCcw size={13} /> Reopen
                        </button>
                      )}
                      {s !== 'dismissed' && (
                        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--text-muted)' }} onClick={() => updateStatus(r.id, 'dismissed')}>
                          <EyeOff size={13} /> Dismiss
                        </button>
                      )}
                      {s === 'dismissed' && (
                        <button className="btn btn-ghost btn-sm" onClick={() => updateStatus(r.id, 'new')}>Restore</button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
            {visible.length === 0 && (
              <Card><EmptyState title="Nothing here" message="No recommendations in this filter." /></Card>
            )}
          </div>
        </>
      )}
    </>
  );
}
