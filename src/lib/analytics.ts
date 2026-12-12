import type { DatasetMeta } from './store';
import type { ParsedCSV } from './csv';

/* ---------- helpers ---------- */

export function colIndex(headers: string[], name: string): number {
  const n = name.toLowerCase();
  return headers.findIndex((h) => h.toLowerCase() === n);
}

export function monthKey(ts: string | undefined | null): string | null {
  if (!ts) return null;
  const d = new Date(ts);
  if (isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function fmtMonth(key: string): string {
  const [y, m] = key.split('-');
  const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${names[parseInt(m, 10) - 1]} ${y}`;
}

export function daysBetween(a: string | undefined, b: string | undefined): number | null {
  if (!a || !b) return null;
  const da = new Date(a).getTime();
  const db = new Date(b).getTime();
  if (isNaN(da) || isNaN(db)) return null;
  return (db - da) / 86400000;
}

export interface DateRange { from: string; to: string } // 'YYYY-MM-DD' or ''

function inRange(ts: string | undefined, range: DateRange): boolean {
  if (!range.from && !range.to) return true;
  const d = new Date(ts ?? '');
  if (isNaN(d.getTime())) return false;
  const day = d.toISOString().slice(0, 10);
  if (range.from && day < range.from) return false;
  if (range.to && day > range.to) return false;
  return true;
}

/* ---------- overview computation ---------- */

export interface MonthlyPoint {
  month: string;
  label: string;
  orders: number;
  revenue: number;
}

export interface OverviewData {
  hasOrders: boolean;
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  avgDeliveryDays: number | null;
  avgReviewScore: number | null;
  onTimeRate: number | null;
  lateDeliveries: number;
  monthly: MonthlyPoint[];
  statusCounts: { name: string; value: number }[];
  topCategories: { name: string; items: number; revenue: number }[];
  insights: { title: string; detail: string; tone: 'blue' | 'green' | 'amber' | 'red' | 'purple' }[];
  recentOrders: {
    orderId: string; status: string; date: string; customerId: string;
    revenue: number | null;
  }[];
  deliveryByMonth: { month: string; label: string; avgDays: number; onTime: number }[];
  missing: string[];
}

interface TableMap { [table: string]: ParsedCSV }

function tableFor(datasets: DatasetMeta[], tables: TableMap, name: string): ParsedCSV | null {
  const meta = datasets.find((d) => d.knownTable === name || d.fileName === `${name}.csv`);
  return meta ? tables[meta.id] ?? null : null;
}

export function computeOverview(datasets: DatasetMeta[], tables: TableMap, range: DateRange): OverviewData {
  const missing: string[] = [];
  const orders = tableFor(datasets, tables, 'olist_orders_dataset');
  const items = tableFor(datasets, tables, 'olist_order_items_dataset');
  const reviews = tableFor(datasets, tables, 'olist_order_reviews_dataset');
  const products = tableFor(datasets, tables, 'olist_products_dataset');
  const translations = tableFor(datasets, tables, 'product_category_name_translation');

  if (!orders) missing.push('orders');
  const hasOrders = !!orders;

  // column indices
  const oi = orders ? {
    id: colIndex(orders.headers, 'order_id'),
    status: colIndex(orders.headers, 'order_status'),
    purchase: colIndex(orders.headers, 'order_purchase_timestamp'),
    delivered: colIndex(orders.headers, 'order_delivered_customer_date'),
    estimated: colIndex(orders.headers, 'order_estimated_delivery_date'),
    customer: colIndex(orders.headers, 'customer_id'),
  } : null;

  const ii = items ? {
    orderId: colIndex(items.headers, 'order_id'),
    productId: colIndex(items.headers, 'product_id'),
    price: colIndex(items.headers, 'price'),
    freight: colIndex(items.headers, 'freight_value'),
  } : null;

  const pi = products ? {
    productId: colIndex(products.headers, 'product_id'),
    category: colIndex(products.headers, 'product_category_name'),
  } : null;

  const ti = translations ? {
    pt: colIndex(translations.headers, 'product_category_name'),
    en: colIndex(translations.headers, 'product_category_name_english'),
  } : null;

  const ri = reviews ? {
    orderId: colIndex(reviews.headers, 'order_id'),
    score: colIndex(reviews.headers, 'review_score'),
  } : null;

  // payments table is loaded for future payment-level analytics; revenue here uses item prices.

  // product -> category map (with translation)
  const catMap = new Map<string, string>();
  if (products && pi && pi.productId >= 0 && pi.category >= 0) {
    const transMap = new Map<string, string>();
    if (translations && ti && ti.pt >= 0 && ti.en >= 0) {
      for (const r of translations.rows) {
        const pt = r[ti.pt]?.trim(); const en = r[ti.en]?.trim();
        if (pt && en) transMap.set(pt, en);
      }
    }
    for (const r of products.rows) {
      const pid = r[pi.productId]?.trim();
      const cat = r[pi.category]?.trim() || 'unknown';
      if (pid) catMap.set(pid, transMap.get(cat) ?? cat);
    }
  }

  // revenue per order (sum of item prices) — merchandise revenue, excludes freight
  const revenueByOrder = new Map<string, number>();
  const catAgg = new Map<string, { items: number; revenue: number }>();
  if (items && ii && ii.orderId >= 0 && ii.price >= 0) {
    for (const r of items.rows) {
      const oid = r[ii.orderId]?.trim();
      const price = parseFloat(r[ii.price] ?? '');
      if (!oid || isNaN(price)) continue;
      revenueByOrder.set(oid, (revenueByOrder.get(oid) ?? 0) + price);
      if (ii.productId >= 0) {
        const cat = catMap.get(r[ii.productId]?.trim() ?? '') ?? 'uncategorized';
        const agg = catAgg.get(cat) ?? { items: 0, revenue: 0 };
        agg.items++;
        agg.revenue += price;
        catAgg.set(cat, agg);
      }
    }
  }

  // review score per order (average if multiple)
  const reviewSum = new Map<string, { sum: number; n: number }>();
  if (reviews && ri && ri.orderId >= 0 && ri.score >= 0) {
    for (const r of reviews.rows) {
      const oid = r[ri.orderId]?.trim();
      const s = parseFloat(r[ri.score] ?? '');
      if (!oid || isNaN(s)) continue;
      const cur = reviewSum.get(oid) ?? { sum: 0, n: 0 };
      cur.sum += s; cur.n++;
      reviewSum.set(oid, cur);
    }
  }

  // ---- pass over orders ----
  let totalOrders = 0, delivered = 0, cancelled = 0;
  let deliveryDaysSum = 0, deliveryDaysN = 0;
  let onTime = 0, late = 0, lateCount = 0;
  const statusCounts = new Map<string, number>();
  const monthly = new Map<string, { orders: number; revenue: number }>();
  const deliveryMonthly = new Map<string, { sum: number; n: number; onTime: number; total: number }>();
  const recent: OverviewData['recentOrders'] = [];
  let reviewScoreSum = 0, reviewScoreN = 0;
  let revenueFiltered = 0;

  if (orders && oi && oi.id >= 0) {
    for (const r of orders.rows) {
      const oid = r[oi.id]?.trim();
      if (!oid) continue;
      const status = (r[oi.status] ?? 'unknown').trim() || 'unknown';
      const purchase = oi.purchase >= 0 ? r[oi.purchase] : undefined;
      if (!inRange(purchase, range)) continue;

      totalOrders++;
      statusCounts.set(status, (statusCounts.get(status) ?? 0) + 1);
      if (status === 'delivered') delivered++;
      if (status === 'canceled') cancelled++;

      const rev = revenueByOrder.get(oid) ?? null;
      if (rev != null) revenueFiltered += rev;

      // monthly aggregation
      const mk = monthKey(purchase);
      if (mk) {
        const m = monthly.get(mk) ?? { orders: 0, revenue: 0 };
        m.orders++;
        if (rev != null) m.revenue += rev;
        monthly.set(mk, m);
      }

      // delivery timing
      const delDate = oi.delivered >= 0 ? r[oi.delivered] : undefined;
      const estDate = oi.estimated >= 0 ? r[oi.estimated] : undefined;
      if (status === 'delivered' && delDate) {
        const dd = daysBetween(purchase, delDate);
        if (dd != null && dd >= 0 && dd < 365) {
          deliveryDaysSum += dd; deliveryDaysN++;
          const dm = monthKey(purchase);
          if (dm) {
            const d = deliveryMonthly.get(dm) ?? { sum: 0, n: 0, onTime: 0, total: 0 };
            d.sum += dd; d.n++;
            if (estDate) {
              d.total++;
              if (new Date(delDate) <= new Date(estDate)) d.onTime++;
            }
            deliveryMonthly.set(dm, d);
          }
        }
        if (estDate) {
          if (new Date(delDate) <= new Date(estDate)) onTime++; else late++;
        }
      } else if (status === 'delivered') {
        lateCount++;
      }

      // reviews
      const rv = reviewSum.get(oid);
      if (rv) { reviewScoreSum += rv.sum / rv.n; reviewScoreN++; }

      // recent orders (keep sorted later)
      recent.push({
        orderId: oid,
        status,
        date: purchase ?? '',
        customerId: oi.customer >= 0 ? (r[oi.customer] ?? '') : '',
        revenue: rev,
      });
    }
  }

  const monthlyPoints: MonthlyPoint[] = [...monthly.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({ month, label: fmtMonth(month), orders: v.orders, revenue: v.revenue }));

  const topCategories = [...catAgg.entries()]
    .map(([name, v]) => ({ name, items: v.items, revenue: v.revenue }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  const insights: OverviewData['insights'] = [];
  const avgReview = reviewScoreN ? reviewScoreSum / reviewScoreN : null;
  const onTimeRateVal = (onTime + late) > 0 ? onTime / (onTime + late) : null;
  const totalRev = revenueFiltered;
  if (totalOrders > 0) {
    const cancelRate = (cancelled / totalOrders) * 100;
    insights.push({
      title: 'Order volume',
      detail: `${totalOrders.toLocaleString()} orders in the selected period — ${delivered.toLocaleString()} delivered, ${cancelled.toLocaleString()} cancelled (${cancelRate.toFixed(1)}%).`,
      tone: cancelRate > 5 ? 'amber' : 'blue',
    });
    if (topCategories.length) {
      const top = topCategories[0];
      const topRev = top.revenue;
      insights.push({
        title: 'Top category',
        detail: `"${top.name}" leads with R$ ${topRev.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} in merchandise revenue across ${top.items.toLocaleString()} items.`,
        tone: 'purple',
      });
    }
    if (avgReview != null) {
      insights.push({
        title: 'Customer satisfaction',
        detail: `Average review score is ${avgReview.toFixed(2)} / 5 across reviewed orders.`,
        tone: avgReview >= 4 ? 'green' : avgReview >= 3 ? 'amber' : 'red',
      });
    }
    if (onTimeRateVal != null) {
      insights.push({
        title: 'Delivery reliability',
        detail: `${(onTimeRateVal * 100).toFixed(1)}% of delivered orders arrived on or before the estimated date (${late.toLocaleString()} late).`,
        tone: onTimeRateVal >= 0.9 ? 'green' : onTimeRateVal >= 0.8 ? 'amber' : 'red',
      });
    }
    const bestMonth = monthlyPoints.reduce<MonthlyPoint | null>((b, m) => (!b || m.revenue > b.revenue ? m : b), null);
    if (bestMonth) {
      insights.push({
        title: 'Peak month',
        detail: `${bestMonth.label} was the strongest month with ${bestMonth.orders.toLocaleString()} orders and R$ ${bestMonth.revenue.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} revenue.`,
        tone: 'blue',
      });
    }
  }

  recent.sort((a, b) => b.date.localeCompare(a.date));

  return {
    hasOrders,
    totalOrders, deliveredOrders: delivered, cancelledOrders: cancelled,
    totalRevenue: totalRev,
    avgDeliveryDays: deliveryDaysN ? deliveryDaysSum / deliveryDaysN : null,
    avgReviewScore: reviewScoreN ? reviewScoreSum / reviewScoreN : null,
    onTimeRate: onTimeRateVal,
    lateDeliveries: late,
    monthly: monthlyPoints,
    statusCounts: [...statusCounts.entries()].map(([name, value]) => ({ name, value })),
    topCategories,
    insights,
    recentOrders: recent.slice(0, 8),
    deliveryByMonth: [...deliveryMonthly.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({
        month, label: fmtMonth(month),
        avgDays: v.n ? v.sum / v.n : 0,
        onTime: v.total ? (v.onTime / v.total) * 100 : 0,
      })),
    missing,
  };
}
