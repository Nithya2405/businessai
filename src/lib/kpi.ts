import type { DatasetMeta } from './store';
import type { ParsedCSV } from './csv';
import { colIndex, monthKey, fmtMonth, daysBetween, type DateRange } from './analytics';

export interface KpiFilters {
  range: DateRange;
  statuses: string[];      // empty = all
  category: string;        // '' = all
  seller: string;          // '' = all
}

export interface KpiResult {
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  itemRevenue: number;
  avgOrderValue: number | null;
  avgDeliveryDays: number | null;
  onTimeRate: number | null;
  lateDeliveries: number;
  avgReviewScore: number | null;
  ordersWithItems: number;
  eligibleDelivered: number;
  monthly: { month: string; label: string; orders: number; revenue: number; delivered: number; cancelled: number }[];
  categories: { name: string; items: number; revenue: number; orders: number }[];
  statusDist: { name: string; value: number }[];
  deliveryMonthly: { month: string; label: string; avgDays: number; onTimePct: number; count: number }[];
  sellers: { name: string; orders: number; revenue: number }[];
  appliedFilters: { label: string; value: string }[];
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

export function computeKpis(
  datasets: DatasetMeta[],
  tables: Record<string, ParsedCSV>,
  filters: KpiFilters,
): KpiResult {
  const find = (name: string) => {
    const meta = datasets.find((d) => d.knownTable === name || d.fileName === `${name}.csv`);
    return meta ? tables[meta.id] ?? null : null;
  };

  const orders = find('olist_orders_dataset');
  const items = find('olist_order_items_dataset');
  const reviews = find('olist_order_reviews_dataset');
  const products = find('olist_products_dataset');
  const translations = find('product_category_name_translation');

  // product -> category (translated)
  const catMap = new Map<string, string>();
  if (products) {
    const trans = new Map<string, string>();
    if (translations) {
      const pi = colIndex(translations.headers, 'product_category_name');
      const ei = colIndex(translations.headers, 'product_category_name_english');
      if (pi >= 0 && ei >= 0) for (const r of translations.rows) {
        const p = r[pi]?.trim(), e = r[ei]?.trim();
        if (p && e) trans.set(p, e);
      }
    }
    const pidI = colIndex(products.headers, 'product_id');
    const catI = colIndex(products.headers, 'product_category_name');
    if (pidI >= 0 && catI >= 0) for (const r of products.rows) {
      const pid = r[pidI]?.trim();
      const cat = r[catI]?.trim() || 'unknown';
      if (pid) catMap.set(pid, trans.get(cat) ?? cat);
    }
  }

  // item-level aggregation per order
  const oi = orders ? {
    id: colIndex(orders.headers, 'order_id'),
    status: colIndex(orders.headers, 'order_status'),
    purchase: colIndex(orders.headers, 'order_purchase_timestamp'),
    delivered: colIndex(orders.headers, 'order_delivered_customer_date'),
    estimated: colIndex(orders.headers, 'order_estimated_delivery_date'),
  } : null;

  const ii = items ? {
    orderId: colIndex(items.headers, 'order_id'),
    productId: colIndex(items.headers, 'product_id'),
    sellerId: colIndex(items.headers, 'seller_id'),
    price: colIndex(items.headers, 'price'),
  } : null;

  const ri = reviews ? {
    orderId: colIndex(reviews.headers, 'order_id'),
    score: colIndex(reviews.headers, 'review_score'),
  } : null;

  // order -> {revenue, cats:Set, sellers:Set}
  const orderItems = new Map<string, { revenue: number; cats: Set<string>; sellers: Set<string> }>();
  if (items && ii && ii.orderId >= 0 && ii.price >= 0) {
    for (const r of items.rows) {
      const oid = r[ii.orderId]?.trim();
      const price = parseFloat(r[ii.price] ?? '');
      if (!oid || isNaN(price)) continue;
      let agg = orderItems.get(oid);
      if (!agg) { agg = { revenue: 0, cats: new Set(), sellers: new Set() }; orderItems.set(oid, agg); }
      agg.revenue += price;
      if (ii.productId >= 0) agg.cats.add(catMap.get(r[ii.productId]?.trim() ?? '') ?? 'uncategorized');
      if (ii.sellerId >= 0) { const s = r[ii.sellerId]?.trim(); if (s) agg.sellers.add(s); }
    }
  }

  // review avg per order
  const revAgg = new Map<string, { sum: number; n: number }>();
  if (reviews && ri && ri.orderId >= 0 && ri.score >= 0) {
    for (const r of reviews.rows) {
      const oid = r[ri.orderId]?.trim();
      const s = parseFloat(r[ri.score] ?? '');
      if (!oid || isNaN(s)) continue;
      const c = revAgg.get(oid) ?? { sum: 0, n: 0 };
      c.sum += s; c.n++;
      revAgg.set(oid, c);
    }
  }

  // eligible order ids after item-level filters (category/seller)
  let eligible: Set<string> | null = null;
  if (filters.category || filters.seller) {
    eligible = new Set<string>();
    for (const [oid, agg] of orderItems) {
      if (filters.category && !agg.cats.has(filters.category)) continue;
      if (filters.seller && !agg.sellers.has(filters.seller)) continue;
      eligible.add(oid);
    }
  }

  const statusSet = filters.statuses.length ? new Set(filters.statuses) : null;

  let totalOrders = 0, delivered = 0, cancelled = 0;
  let revenue = 0, ordersWithItems = 0;
  let dDaysSum = 0, dDaysN = 0, onTime = 0, eligibleDelivered = 0, late = 0;
  let reviewSum = 0, reviewN = 0;
  const statusDist = new Map<string, number>();
  const monthly = new Map<string, { orders: number; revenue: number; delivered: number; cancelled: number }>();
  const deliveryMonthly = new Map<string, { sum: number; n: number; onTime: number; total: number }>();
  const catAgg = new Map<string, { items: number; revenue: number; orders: Set<string> }>();
  const sellerAgg = new Map<string, { orders: Set<string>; revenue: number }>();

  if (orders && oi && oi.id >= 0) {
    for (const r of orders.rows) {
      const oid = r[oi.id]?.trim();
      if (!oid) continue;
      const status = (r[oi.status] ?? 'unknown').trim() || 'unknown';
      const purchase = oi.purchase >= 0 ? r[oi.purchase] : undefined;
      if (!inRange(purchase, filters.range)) continue;
      if (statusSet && !statusSet.has(status)) continue;
      if (eligible && !eligible.has(oid)) continue;

      totalOrders++;
      statusDist.set(status, (statusDist.get(status) ?? 0) + 1);
      const itemAgg = orderItems.get(oid);
      if (itemAgg) {
        revenue += itemAgg.revenue;
        ordersWithItems++;
        for (const c of itemAgg.cats) {
          const a = catAgg.get(c) ?? { items: 0, revenue: 0, orders: new Set<string>() };
          // attribute full order revenue proportionally? keep item revenue only — we don't track per-cat revenue here
          a.orders.add(oid);
          catAgg.set(c, a);
        }
        for (const s of itemAgg.sellers) {
          const a = sellerAgg.get(s) ?? { orders: new Set<string>(), revenue: 0 };
          a.orders.add(oid);
          a.revenue += itemAgg.revenue / itemAgg.sellers.size;
          sellerAgg.set(s, a);
        }
      }
      if (status === 'delivered') delivered++;
      if (status === 'canceled') cancelled++;

      const mk = monthKey(purchase);
      if (mk) {
        const m = monthly.get(mk) ?? { orders: 0, revenue: 0, delivered: 0, cancelled: 0 };
        m.orders++;
        if (itemAgg) m.revenue += itemAgg.revenue;
        if (status === 'delivered') m.delivered++;
        if (status === 'canceled') m.cancelled++;
        monthly.set(mk, m);
      }

      const delDate = oi.delivered >= 0 ? r[oi.delivered] : undefined;
      const estDate = oi.estimated >= 0 ? r[oi.estimated] : undefined;
      if (status === 'delivered' && delDate) {
        eligibleDelivered++;
        const dd = daysBetween(purchase, delDate);
        if (dd != null && dd >= 0 && dd < 365) {
          dDaysSum += dd; dDaysN++;
          const dm = monthKey(purchase);
          if (dm) {
            const d = deliveryMonthly.get(dm) ?? { sum: 0, n: 0, onTime: 0, total: 0 };
            d.sum += dd; d.n++;
            if (estDate) { d.total++; if (new Date(delDate) <= new Date(estDate)) d.onTime++; }
            deliveryMonthly.set(dm, d);
          }
        }
        if (estDate) {
          if (new Date(delDate) <= new Date(estDate)) onTime++; else late++;
        }
      }

      const rv = revAgg.get(oid);
      if (rv) { reviewSum += rv.sum / rv.n; reviewN++; }
    }
  }

  // Category revenue: second pass over items, restricted to orders passing all filters.
  // Build order->purchase/status index first.
  const orderInfo = new Map<string, { purchase?: string; status: string }>();
  if (orders && oi && oi.id >= 0) {
    for (const r of orders.rows) {
      const oid = r[oi.id]?.trim();
      if (!oid) continue;
      orderInfo.set(oid, {
        purchase: oi.purchase >= 0 ? r[oi.purchase] : undefined,
        status: (r[oi.status] ?? '').trim(),
      });
    }
  }
  const catRevenue = new Map<string, number>();
  if (items && ii && ii.orderId >= 0 && ii.price >= 0) {
    for (const r of items.rows) {
      const oid = r[ii.orderId]?.trim();
      if (!oid) continue;
      const info = orderInfo.get(oid);
      if (!info) continue;
      if (!inRange(info.purchase, filters.range)) continue;
      if (statusSet && !statusSet.has(info.status)) continue;
      if (eligible && !eligible.has(oid)) continue;
      const price = parseFloat(r[ii.price] ?? '');
      if (isNaN(price)) continue;
      const cat = ii.productId >= 0 ? (catMap.get(r[ii.productId]?.trim() ?? '') ?? 'uncategorized') : 'uncategorized';
      catRevenue.set(cat, (catRevenue.get(cat) ?? 0) + price);
    }
  }
  const categories = [...catAgg.entries()]
    .map(([name, v]) => ({ name, items: 0, revenue: catRevenue.get(name) ?? 0, orders: v.orders.size }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);

  const sellers = [...sellerAgg.entries()]
    .map(([name, v]) => ({ name, orders: v.orders.size, revenue: v.revenue }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);

  const appliedFilters: { label: string; value: string }[] = [];
  if (filters.range.from) appliedFilters.push({ label: 'From', value: filters.range.from });
  if (filters.range.to) appliedFilters.push({ label: 'To', value: filters.range.to });
  if (filters.statuses.length) appliedFilters.push({ label: 'Status', value: filters.statuses.join(', ') });
  if (filters.category) appliedFilters.push({ label: 'Category', value: filters.category });
  if (filters.seller) appliedFilters.push({ label: 'Seller', value: filters.seller });

  return {
    totalOrders, deliveredOrders: delivered, cancelledOrders: cancelled,
    itemRevenue: revenue,
    avgOrderValue: ordersWithItems ? revenue / ordersWithItems : null,
    avgDeliveryDays: dDaysN ? dDaysSum / dDaysN : null,
    onTimeRate: (onTime + late) > 0 ? onTime / (onTime + late) : null,
    lateDeliveries: late,
    avgReviewScore: reviewN ? reviewSum / reviewN : null,
    ordersWithItems, eligibleDelivered,
    monthly: [...monthly.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month, label: fmtMonth(month), ...v })),
    categories,
    statusDist: [...statusDist.entries()].map(([name, value]) => ({ name, value })),
    deliveryMonthly: [...deliveryMonthly.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({
        month, label: fmtMonth(month),
        avgDays: v.n ? v.sum / v.n : 0,
        onTimePct: v.total ? (v.onTime / v.total) * 100 : 0,
        count: v.n,
      })),
    sellers,
    appliedFilters,
  };
}

/** Distinct order statuses present in the orders table. */
export function orderStatuses(orders: ParsedCSV | null): string[] {
  if (!orders) return [];
  const i = colIndex(orders.headers, 'order_status');
  if (i < 0) return [];
  const s = new Set<string>();
  for (const r of orders.rows) { const v = (r[i] ?? '').trim(); if (v) s.add(v); }
  return [...s].sort();
}
