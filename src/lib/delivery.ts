import type { DatasetMeta } from './store';
import type { ParsedCSV } from './csv';
import { colIndex, monthKey, fmtMonth, daysBetween, type DateRange } from './analytics';

export interface DeliveryResult {
  totalDelivered: number;
  onTime: number;
  late: number;
  unknownEstimate: number;
  onTimeRate: number | null;
  avgDays: number | null;
  medianDays: number | null;
  p90Days: number | null;
  monthly: { month: string; label: string; avgDays: number; onTimePct: number; count: number }[];
  delayBuckets: { bucket: string; count: number }[];
  byState: { state: string; delivered: number; late: number; lateRate: number; avgDays: number }[];
  bySeller: { seller: string; delivered: number; late: number; lateRate: number; avgDays: number }[];
  recentLate: {
    orderId: string; state: string; seller: string;
    purchase: string; delivered: string; estimated: string;
    delayDays: number; delayVsEstimate: number;
  }[];
  hasData: boolean;
}

function inRange(ts: string | undefined, range: DateRange): boolean {
  if (!range.from && !range.to) return true;
  const d = new Date(ts ?? '');
  if (isNaN(d.getTime())) return false;
  const day = d.toISOString().slice(0, 10);
  if (range.from && day < range.from) return false;
  if (range.to && day > range.to) return false;
  return true;
}

export function computeDelivery(
  datasets: DatasetMeta[],
  tables: Record<string, ParsedCSV>,
  range: DateRange,
): DeliveryResult {
  const find = (name: string) => {
    const meta = datasets.find((d) => d.knownTable === name || d.fileName === `${name}.csv`);
    return meta ? tables[meta.id] ?? null : null;
  };
  const orders = find('olist_orders_dataset');
  const items = find('olist_order_items_dataset');
  const customers = find('olist_customers_dataset');
  const empty: DeliveryResult = {
    totalDelivered: 0, onTime: 0, late: 0, unknownEstimate: 0,
    onTimeRate: null, avgDays: null, medianDays: null, p90Days: null,
    monthly: [], delayBuckets: [], byState: [], bySeller: [], recentLate: [], hasData: false,
  };
  if (!orders) return empty;

  const oi = {
    id: colIndex(orders.headers, 'order_id'),
    status: colIndex(orders.headers, 'order_status'),
    purchase: colIndex(orders.headers, 'order_purchase_timestamp'),
    delivered: colIndex(orders.headers, 'order_delivered_customer_date'),
    estimated: colIndex(orders.headers, 'order_estimated_delivery_date'),
    customer: colIndex(orders.headers, 'customer_id'),
  };
  if (oi.id < 0 || oi.purchase < 0 || oi.delivered < 0) return empty;

  // customer_id -> state
  const custState = new Map<string, string>();
  if (customers) {
    const ci = colIndex(customers.headers, 'customer_id');
    const si = colIndex(customers.headers, 'customer_state');
    if (ci >= 0 && si >= 0) for (const r of customers.rows) {
      const cid = r[ci]?.trim();
      if (cid) custState.set(cid, (r[si] ?? '??').trim() || '??');
    }
  }

  // order -> seller (first item seller; most orders have 1 seller)
  const orderSeller = new Map<string, string>();
  if (items) {
    const ii = { orderId: colIndex(items.headers, 'order_id'), seller: colIndex(items.headers, 'seller_id') };
    if (ii.orderId >= 0 && ii.seller >= 0) {
      for (const r of items.rows) {
        const oid = r[ii.orderId]?.trim();
        const s = r[ii.seller]?.trim();
        if (oid && s && !orderSeller.has(oid)) orderSeller.set(oid, s);
      }
    }
  }

  const days: number[] = [];
  const monthly = new Map<string, { sum: number; n: number; onTime: number; total: number }>();
  const stateAgg = new Map<string, { d: number; e: number; late: number; daysSum: number }>();
  const sellerAgg = new Map<string, { d: number; e: number; late: number; daysSum: number }>();
  const delayVsEst: number[] = [];
  const recentLate: DeliveryResult['recentLate'] = [];
  const buckets = [
    { name: 'On time / early', test: (d: number) => d <= 0 },
    { name: '1–3 days late', test: (d: number) => d > 0 && d <= 3 },
    { name: '4–7 days late', test: (d: number) => d > 3 && d <= 7 },
    { name: '8–14 days late', test: (d: number) => d > 7 && d <= 14 },
    { name: '15+ days late', test: (d: number) => d > 14 },
  ].map((b) => ({ bucket: b.name, count: 0 }));
  let totalDelivered = 0, onTime = 0, late = 0, unknownEst = 0;

  for (const r of orders.rows) {
    const oid = r[oi.id]?.trim();
    if (!oid) continue;
    if ((r[oi.status] ?? '').trim() !== 'delivered') continue;
    const purchase = r[oi.purchase];
    const delDate = r[oi.delivered];
    if (!inRange(purchase, range)) continue;
    const dd = daysBetween(purchase, delDate);
    if (dd == null || dd < 0 || dd > 365) continue;

    totalDelivered++;
    days.push(dd);
    const est = oi.estimated >= 0 ? r[oi.estimated] : undefined;
    const state = custState.get((oi.customer >= 0 ? r[oi.customer] : '')?.trim() ?? '') ?? '??';
    const seller = orderSeller.get(oid) ?? 'unknown';

    // monthly
    const mk = monthKey(purchase);
    if (mk) {
      const m = monthly.get(mk) ?? { sum: 0, n: 0, onTime: 0, total: 0 };
      m.sum += dd; m.n++;
      if (est) { m.total++; if (new Date(delDate) <= new Date(est)) m.onTime++; }
      monthly.set(mk, m);
    }

    // state & seller aggregates (only where estimate exists for late rate)
    const sa = stateAgg.get(state) ?? { d: 0, e: 0, late: 0, daysSum: 0 };
    sa.d++; sa.daysSum += dd;
    if (est) sa.e++;
    if (est) {
      const isLate = new Date(delDate) > new Date(est);
      const dve = Math.max(0, daysBetween(est, delDate) ?? 0);
      const bucketName = dve <= 0 ? 'On time / early' : dve <= 3 ? '1–3 days late' : dve <= 7 ? '4–7 days late' : dve <= 14 ? '8–14 days late' : '15+ days late';
      const bi = buckets.findIndex((b) => b.bucket === bucketName);
      if (bi >= 0) buckets[bi].count++;
      if (isLate) sa.late++;
      else onTime++;
      if (isLate) {
        late++;
        delayVsEst.push(dve);
        recentLate.push({
          orderId: oid, state, seller,
          purchase, delivered: delDate, estimated: est ?? '',
          delayDays: dd, delayVsEstimate: dve,
        });
        const sl = sellerAgg.get(seller) ?? { d: 0, e: 0, late: 0, daysSum: 0 };
        sl.d++; sl.e++; sl.late++; sl.daysSum += dd;
        sellerAgg.set(seller, sl);
      }
    } else {
      unknownEst++;
    }
    stateAgg.set(state, sa);
    if (est && new Date(delDate) <= new Date(est)) {
      const sl = sellerAgg.get(seller) ?? { d: 0, e: 0, late: 0, daysSum: 0 };
      sl.d++; sl.e++; sl.daysSum += dd;
      sellerAgg.set(seller, sl);
    }
  }

  days.sort((a, b) => a - b);
  const avgDays = days.length ? days.reduce((s, v) => s + v, 0) / days.length : null;
  const medianDays = days.length ? days[Math.floor(days.length / 2)] : null;
  const p90Days = days.length ? days[Math.floor(days.length * 0.9)] : null;
  delayVsEst.sort((a, b) => a - b);

  recentLate.sort((a, b) => b.delayVsEstimate - a.delayVsEstimate);

  return {
    totalDelivered, onTime, late, unknownEstimate: unknownEst,
    onTimeRate: (onTime + late) > 0 ? onTime / (onTime + late) : null,
    avgDays, medianDays, p90Days,
    monthly: [...monthly.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month, label: fmtMonth(month), avgDays: v.n ? v.sum / v.n : 0, onTimePct: v.total ? (v.onTime / v.total) * 100 : 0, count: v.n })),
    delayBuckets: buckets,
    byState: [...stateAgg.entries()]
      .filter(([, v]) => v.e >= 200)
      .map(([state, v]) => ({ state, delivered: v.d, late: v.late, lateRate: v.e ? v.late / v.e : 0, avgDays: v.d ? v.daysSum / v.d : 0 }))
      .sort((a, b) => b.lateRate - a.lateRate)
      .slice(0, 10),
    bySeller: [...sellerAgg.entries()]
      .filter(([, v]) => v.e >= 50)
      .map(([seller, v]) => ({ seller, delivered: v.d, late: v.late, lateRate: v.e ? v.late / v.e : 0, avgDays: v.d ? v.daysSum / v.d : 0 }))
      .sort((a, b) => b.lateRate - a.lateRate)
      .slice(0, 10),
    recentLate: recentLate.slice(0, 15),
    hasData: totalDelivered > 0,
  };
}
