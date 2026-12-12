import type { DatasetMeta } from './store';
import type { ParsedCSV } from './csv';
import { computeKpis } from './kpi';
import { computeDelivery } from './delivery';

export type RecCategory = 'delivery' | 'seller' | 'category' | 'customer' | 'cancellation' | 'revenue';
export type Priority = 'high' | 'medium' | 'low';
export type RecStatus = 'new' | 'acknowledged' | 'dismissed';

export interface Recommendation {
  id: string;
  category: RecCategory;
  priority: Priority;
  title: string;
  explanation: string;
  evidence: string[];
  action: string;
}

const CAT_LABEL: Record<RecCategory, string> = {
  delivery: 'Delivery Optimization',
  seller: 'Seller Performance',
  category: 'Category Performance',
  customer: 'Customer Experience',
  cancellation: 'Order Cancellation',
  revenue: 'Revenue Improvement',
};

export function categoryLabel(c: RecCategory) { return CAT_LABEL[c]; }

const NO_FILTERS = { range: { from: '', to: '' }, statuses: [] as string[], category: '', seller: '' };

export function generateRecommendations(
  datasets: DatasetMeta[],
  tables: Record<string, ParsedCSV>,
): Recommendation[] {
  const recs: Recommendation[] = [];
  const k = computeKpis(datasets, tables, NO_FILTERS);
  const d = computeDelivery(datasets, tables, { from: '', to: '' });

  // --- delivery ---
  if (d.hasData && d.onTimeRate != null) {
    const lateRate = 1 - d.onTimeRate;
    if (lateRate > 0.12) {
      recs.push({
        id: 'delivery-late-rate', category: 'delivery', priority: lateRate > 0.18 ? 'high' : 'medium',
        title: `Late delivery rate is ${(lateRate * 100).toFixed(1)}%`,
        explanation: `${d.late.toLocaleString()} of ${((d.onTime + d.late)).toLocaleString()} estimated deliveries arrived after the promised date. Average delivery takes ${d.avgDays?.toFixed(1)} days with a p90 of ${d.p90Days?.toFixed(0)} days.`,
        evidence: [
          `On-time rate: ${d.onTimeRate != null ? (d.onTimeRate * 100).toFixed(1) : '—'}%`,
          `Late deliveries: ${d.late.toLocaleString()}`,
          `Avg delivery time: ${d.avgDays?.toFixed(1)} days · p90 ${d.p90Days?.toFixed(0)} days`,
        ],
        action: 'Renegotiate carrier SLAs for the worst lanes, add buffer days to estimates for distant states, and proactively notify customers of delays.',
      });
    }
    if (d.avgDays != null && d.avgDays > 10) {
      recs.push({
        id: 'delivery-avg-time', category: 'delivery', priority: 'medium',
        title: `Average delivery takes ${d.avgDays.toFixed(1)} days`,
        explanation: `Across ${d.totalDelivered.toLocaleString()} delivered orders, mean transit time is ${d.avgDays.toFixed(1)} days (median ${d.medianDays?.toFixed(1)}, p90 ${d.p90Days?.toFixed(0)}). Longer windows increase cancellation and review risk.`,
        evidence: [
          `Avg: ${d.avgDays.toFixed(1)} days · Median: ${d.medianDays?.toFixed(1)} · p90: ${d.p90Days?.toFixed(0)}`,
          `${d.delayBuckets.find((b) => b.bucket === '15+ days late')?.count.toLocaleString() ?? 0} deliveries ran 15+ days past estimate`,
        ],
        action: 'Audit carrier transit-time SLAs by lane and test faster shipping tiers on high-value orders.',
      });
    }
    if (d.byState.length && d.byState[0].lateRate > (d.onTimeRate != null ? (1 - d.onTimeRate) : 0) * 1.5) {
      const worst = d.byState[0];
      recs.push({
        id: 'delivery-worst-state', category: 'delivery', priority: 'medium',
        title: `${worst.state} has the worst late-delivery rate (${(worst.lateRate * 100).toFixed(1)}%)`,
        explanation: `Among states with ≥200 estimated deliveries, ${worst.state} delivers late ${(worst.lateRate * 100).toFixed(1)}% of the time vs the overall ${( (1 - (d.onTimeRate ?? 1)) * 100).toFixed(1)}%.`,
        evidence: [
          `${worst.state}: ${worst.late.toLocaleString()} late of ${worst.delivered.toLocaleString()} delivered`,
          `Average delivery time there: ${worst.avgDays.toFixed(1)} days`,
        ],
        action: `Prioritize ${worst.state} for carrier route review, regional warehouse stocking, or shipping-method upgrades.`,
      });
    }
    if (d.bySeller.length && d.bySeller[0].lateRate > 0.2) {
      const worst = d.bySeller[0];
      recs.push({
        id: 'seller-late', category: 'seller', priority: 'medium',
        title: `Top underperforming seller ships ${(worst.lateRate * 100).toFixed(1)}% late`,
        explanation: `Seller ${worst.seller.slice(0, 12)}… has a ${(worst.lateRate * 100).toFixed(1)}% late rate across ${worst.delivered.toLocaleString()} estimated deliveries — well above the platform average.`,
        evidence: [
          `Late rate: ${(worst.lateRate * 100).toFixed(1)}% vs platform ~${((1 - (d.onTimeRate ?? 1)) * 100).toFixed(1)}%`,
          `Avg delivery time: ${worst.avgDays.toFixed(1)} days`,
        ],
        action: 'Contact the seller to review dispatch times, or adjust their estimated-delivery promises to match actual performance.',
      });
    }
  }

  // --- cancellation ---
  if (k.totalOrders > 0) {
    const cancelRate = k.cancelledOrders / k.totalOrders;
    if (cancelRate > 0.02) {
      recs.push({
        id: 'cancellation-rate', category: 'cancellation', priority: cancelRate > 0.05 ? 'high' : 'medium',
        title: `Order cancellation rate is ${(cancelRate * 100).toFixed(1)}%`,
        explanation: `${k.cancelledOrders.toLocaleString()} of ${k.totalOrders.toLocaleString()} orders were cancelled — each cancellation wastes picking, payment and listing effort.`,
        evidence: [`Cancelled: ${k.cancelledOrders.toLocaleString()}`, `Total orders: ${k.totalOrders.toLocaleString()}`],
        action: 'Investigate cancellation reasons by state/category, tighten stock sync with sellers, and consider auto-cancelling stale unpaid orders faster.',
      });
    }
  }

  // --- category concentration ---
  const totalCatRev = k.categories.reduce((s, c) => s + c.revenue, 0);
  if (k.categories.length && totalCatRev > 0) {
    const top = k.categories[0];
    const share = top.revenue / totalCatRev;
    if (share > 0.2) {
      recs.push({
        id: 'category-concentration', category: 'category', priority: 'low',
        title: `"${top.name}" drives ${(share * 100).toFixed(0)}% of item revenue`,
        explanation: `The top category concentrates revenue — healthy for focus, risky for diversification.`,
        evidence: [
          `${top.name}: R$ ${top.revenue.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} across ${top.orders.toLocaleString()} orders`,
          `Top-10 categories cover most revenue`,
        ],
        action: 'Protect supply for top categories and run targeted promotions on mid-tier categories to broaden the revenue base.',
      });
    }
  }

  // --- customer experience ---
  if (k.avgReviewScore != null) {
    if (k.avgReviewScore < 4.0) {
      recs.push({
        id: 'review-score', category: 'customer', priority: k.avgReviewScore < 3.7 ? 'high' : 'medium',
        title: `Average review score is ${k.avgReviewScore.toFixed(2)}/5`,
        explanation: 'Customer sentiment is below the 4.0 benchmark, which correlates with delivery delays and product issues in marketplace data.',
        evidence: [`Avg review score: ${k.avgReviewScore.toFixed(2)}`, `Reviewed orders contributing to average`],
        action: 'Mine 1–3 star review comments for recurring complaints (delivery, packaging, product accuracy) and assign owners to the top issues.',
      });
    }
  }

  // --- revenue trend ---
  if (k.monthly.length >= 4) {
    const mid = Math.floor(k.monthly.length / 2);
    const firstHalf = k.monthly.slice(0, mid).reduce((s, m) => s + m.orders, 0);
    const secondHalf = k.monthly.slice(mid).reduce((s, m) => s + m.orders, 0);
    if (firstHalf > 0 && secondHalf / firstHalf < 0.7) {
      recs.push({
        id: 'revenue-decline', category: 'revenue', priority: 'high',
        title: 'Order volume declined sharply in the second half of the period',
        explanation: `Monthly orders fell ~${((1 - secondHalf / firstHalf) * 100).toFixed(0)}% comparing halves of the observed timeline — investigate whether this is seasonal or structural.`,
        evidence: [
          `First half orders: ${firstHalf.toLocaleString()}`,
          `Second half orders: ${secondHalf.toLocaleString()}`,
        ],
        action: 'Compare marketing spend and seller activity across periods; if the drop is seasonal, plan inventory and campaigns accordingly.',
      });
    }
  }

  // --- AOV ---
  if (k.avgOrderValue != null && k.avgOrderValue < 100) {
    recs.push({
      id: 'low-aov', category: 'revenue', priority: 'low',
      title: `Average order value is R$ ${k.avgOrderValue.toFixed(2)}`,
      explanation: 'Low basket size relative to marketplace benchmarks suggests bundling and cross-sell headroom.',
      evidence: [`AOV: R$ ${k.avgOrderValue.toFixed(2)}`, `Item revenue: R$ ${k.itemRevenue.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`],
      action: 'Test bundle recommendations and free-shipping thresholds just above current AOV to lift basket size.',
    });
  }

  // --- review response time proxy: orders without reviews? skip ---

  return recs.sort((a, b) => {
    const p = { high: 0, medium: 1, low: 2 };
    return p[a.priority] - p[b.priority];
  });
}

/* ---------- status persistence ---------- */

const STATUS_KEY = 'businessai_rec_status_v1';

export function loadRecStatuses(): Record<string, RecStatus> {
  try { return JSON.parse(localStorage.getItem(STATUS_KEY) ?? '{}'); } catch { return {}; }
}
export function setRecStatus(id: string, status: RecStatus) {
  try {
    const m = loadRecStatuses();
    if (status === 'new') delete m[id]; else m[id] = status;
    localStorage.setItem(STATUS_KEY, JSON.stringify(m));
  } catch { /* ignore */ }
}

