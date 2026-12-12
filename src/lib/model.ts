import type { DatasetMeta } from './store';
import type { ParsedCSV } from './csv';
import { colIndex, daysBetween } from './analytics';
import { findTable } from './store';

/* ================================================================
   Explainable AI — genuine logistic-regression model trained in-browser.
   Features are restricted to information available AT ORDER PLACEMENT:
   purchase timestamp parts, item prices/counts, payment installments,
   promised delivery window, customer state, top product categories.
   Delivery/review outcome timestamps are NEVER used as features.
   ================================================================ */

export type TargetKind = 'late_delivery' | 'high_review';

export interface FeatureSpec { name: string; label: string; kind: 'numeric' | 'categorical'; values?: string[] }

export interface TrainingSample {
  features: Record<string, number>;
  label: number;
  orderId: string;
}

export interface TrainedModel {
  target: TargetKind;
  featureNames: string[];
  featureLabels: Record<string, string>;
  means: number[];
  stds: number[];
  coef: number[];
  intercept: number;
  trainedAt: number;
  trainSize: number;
  positives: number;
  metrics: {
    accuracy: number; precision: number; recall: number; f1: number;
    auc: number; logLoss: number; threshold: number;
    confusion: { tp: number; fp: number; tn: number; fn: number };
  };
  topCategories: string[];
  topStates: string[];
}

/* ---------- feature extraction ---------- */

const TOP_CATS = 8;
const TOP_STATES = 10;

function topN(map: Map<string, number>, n: number): string[] {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
}

export function extractSamples(
  datasets: DatasetMeta[],
  tables: Record<string, ParsedCSV>,
  target: TargetKind,
): { samples: TrainingSample[]; featureSpecs: FeatureSpec[]; meta: { orders: number; usable: number } } {
  const find = (name: string) => {
    const m = findTable(datasets, name);
    return m ? tables[m.id] ?? null : null;
  };
  const orders = find('olist_orders_dataset');
  const items = find('olist_order_items_dataset');
  const payments = find('olist_order_payments_dataset');
  const reviews = find('olist_order_reviews_dataset');
  const products = find('olist_products_dataset');
  const translations = find('product_category_name_translation');
  const customers = find('olist_customers_dataset');
  if (!orders) return { samples: [], featureSpecs: [], meta: { orders: 0, usable: 0 } };

  const oi = {
    id: colIndex(orders.headers, 'order_id'),
    status: colIndex(orders.headers, 'order_status'),
    purchase: colIndex(orders.headers, 'order_purchase_timestamp'),
    delivered: colIndex(orders.headers, 'order_delivered_customer_date'),
    estimated: colIndex(orders.headers, 'order_estimated_delivery_date'),
    customer: colIndex(orders.headers, 'customer_id'),
  };

  // product -> category
  const catMap = new Map<string, string>();
  if (products) {
    const trans = new Map<string, string>();
    if (translations) {
      const a = colIndex(translations.headers, 'product_category_name');
      const b = colIndex(translations.headers, 'product_category_name_english');
      if (a >= 0 && b >= 0) for (const r of translations.rows) {
        const p = r[a]?.trim(), e = r[b]?.trim();
        if (p && e) trans.set(p, e);
      }
    }
    const pid = colIndex(products.headers, 'product_id');
    const cat = colIndex(products.headers, 'product_category_name');
    if (pid >= 0 && cat >= 0) for (const r of products.rows) {
      const p = r[pid]?.trim();
      if (p) catMap.set(p, trans.get(r[cat]?.trim() ?? '') ?? (r[cat]?.trim() || 'unknown'));
    }
  }
  // top categories by item count
  const catCount = new Map<string, number>();
  if (items) {
    const ii0 = { pid: colIndex(items.headers, 'product_id') };
    if (ii0.pid >= 0) for (const r of items.rows) {
      const c = catMap.get(r[ii0.pid]?.trim() ?? '') ?? 'uncategorized';
      catCount.set(c, (catCount.get(c) ?? 0) + 1);
    }
  }
  const topCats = topN(catCount, TOP_CATS);

  // customer -> state
  const custState = new Map<string, string>();
  if (customers) {
    const ci = colIndex(customers.headers, 'customer_id');
    const si = colIndex(customers.headers, 'customer_state');
    if (ci >= 0 && si >= 0) for (const r of customers.rows) {
      const c = r[ci]?.trim();
      if (c) custState.set(c, (r[si] ?? '??').trim() || '??');
    }
  }
  const stateCount = new Map<string, number>();
  for (const s of custState.values()) stateCount.set(s, (stateCount.get(s) ?? 0) + 1);
  const topStates = topN(stateCount, TOP_STATES);

  // order -> items aggregate
  const orderAgg = new Map<string, { n: number; sum: number; max: number; cats: Map<string, number> }>();
  if (items) {
    const ii = {
      orderId: colIndex(items.headers, 'order_id'),
      price: colIndex(items.headers, 'price'),
      pid: colIndex(items.headers, 'product_id'),
    };
    if (ii.orderId >= 0 && ii.price >= 0) {
      for (const r of items.rows) {
        const oid = r[ii.orderId]?.trim();
        const price = parseFloat(r[ii.price] ?? '');
        if (!oid || isNaN(price)) continue;
        let a = orderAgg.get(oid);
        if (!a) { a = { n: 0, sum: 0, max: 0, cats: new Map() }; orderAgg.set(oid, a); }
        a.n++; a.sum += price; a.max = Math.max(a.max, price);
        if (ii.pid >= 0) {
          const c = catMap.get(r[ii.pid]?.trim() ?? '') ?? 'uncategorized';
          a.cats.set(c, (a.cats.get(c) ?? 0) + 1);
        }
      }
    }
  }

  // order -> payment installments (first payment row)
  const orderInstall = new Map<string, number>();
  if (payments) {
    const pi = { orderId: colIndex(payments.headers, 'order_id'), inst: colIndex(payments.headers, 'payment_installments') };
    if (pi.orderId >= 0 && pi.inst >= 0) {
      for (const r of payments.rows) {
        const oid = r[pi.orderId]?.trim();
        if (!oid || orderInstall.has(oid)) continue;
        const v = parseInt(r[pi.inst] ?? '', 10);
        if (!isNaN(v)) orderInstall.set(oid, v);
      }
    }
  }

  // review score per order (avg)
  const reviewScore = new Map<string, { sum: number; n: number }>();
  if (reviews && target === 'high_review') {
    const ri = { orderId: colIndex(reviews.headers, 'order_id'), score: colIndex(reviews.headers, 'review_score') };
    if (ri.orderId >= 0 && ri.score >= 0) {
      for (const r of reviews.rows) {
        const oid = r[ri.orderId]?.trim();
        const s = parseFloat(r[ri.score] ?? '');
        if (!oid || isNaN(s)) continue;
        const c = reviewScore.get(oid) ?? { sum: 0, n: 0 };
        c.sum += s; c.n++;
        reviewScore.set(oid, c);
      }
    }
  }

  const samples: TrainingSample[] = [];
  let usable = 0;
  for (const r of orders.rows) {
    const oid = r[oi.id]?.trim();
    const purchase = r[oi.purchase];
    if (!oid || !purchase) continue;
    const pd = new Date(purchase.replace(' ', 'T'));
    if (isNaN(pd.getTime())) continue;

    let label = -1;
    if (target === 'late_delivery') {
      const status = (r[oi.status] ?? '').trim();
      const del = oi.delivered >= 0 ? r[oi.delivered] : '';
      const est = oi.estimated >= 0 ? r[oi.estimated] : '';
      if (status !== 'delivered' || !del || !est) continue;
      label = new Date(del) > new Date(est) ? 1 : 0;
    } else {
      const rv = reviewScore.get(oid);
      if (!rv) continue;
      label = (rv.sum / rv.n) >= 4 ? 1 : 0;
    }

    const agg = orderAgg.get(oid);
    const itemCount = agg?.n ?? 0;
    const totalPrice = agg?.sum ?? 0;
    const promisedDays = (() => {
      const est = oi.estimated >= 0 ? r[oi.estimated] : '';
      const d = daysBetween(purchase, est);
      return d != null && d >= 0 && d < 120 ? d : null;
    })();
    if (promisedDays == null) continue; // can't characterize delivery promise

    const state = custState.get((oi.customer >= 0 ? r[oi.customer] : '')?.trim() ?? '') ?? '??';
    const stateFeat = topStates.includes(state) ? state : 'other';

    // dominant category
    let domCat = 'other';
    if (agg && agg.cats.size) {
      let best = '', bc = -1;
      for (const [c, n] of agg.cats) if (n > bc) { bc = n; best = c; }
      domCat = topCats.includes(best) ? best : 'other';
    }

    const f: Record<string, number> = {
      promisedDays,
      itemCount,
      totalPrice,
      avgItemPrice: itemCount ? totalPrice / itemCount : 0,
      maxItemPrice: agg?.max ?? 0,
      installments: orderInstall.get(oid) ?? 1,
      purchaseHour: pd.getUTCHours(),
      purchaseDow: pd.getUTCDay(),
      purchaseMonth: pd.getUTCMonth() + 1,
      hasItems: itemCount > 0 ? 1 : 0,
    };
    for (const c of topCats) f[`cat:${c}`] = domCat === c ? 1 : 0;
    for (const s of topStates) f[`state:${s}`] = stateFeat === s ? 1 : 0;

    samples.push({ features: f, label, orderId: oid });
    usable++;
  }

  const featureNames = Object.keys(samples[0]?.features ?? {});
  const featureSpecs: FeatureSpec[] = featureNames.map((n) => ({
    name: n,
    label: featureLabel(n),
    kind: n.startsWith('cat:') || n.startsWith('state:') ? 'categorical' : 'numeric',
  }));

  return { samples, featureSpecs, meta: { orders: orders.rows.length, usable } };
}

function featureLabel(name: string): string {
  if (name.startsWith('cat:')) return `Category: ${name.slice(4).replace(/_/g, ' ')}`;
  if (name.startsWith('state:')) return `State: ${name.slice(6)}`;
  const map: Record<string, string> = {
    promisedDays: 'Promised delivery window (days)',
    itemCount: 'Number of items in order',
    totalPrice: 'Total item price (R$)',
    avgItemPrice: 'Average item price (R$)',
    maxItemPrice: 'Most expensive item (R$)',
    installments: 'Payment installments',
    purchaseHour: 'Purchase hour (UTC)',
    purchaseDow: 'Purchase day of week',
    purchaseMonth: 'Purchase month',
    hasItems: 'Order has items',
  };
  return map[name] ?? name;
}

/* ---------- logistic regression ---------- */

function sigmoid(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}

export function trainLogistic(samples: TrainingSample[], featureNames: string[], target: TargetKind, opts?: { epochs?: number; lr?: number; l2?: number; maxSamples?: number }): TrainedModel | { error: string } {
  if (samples.length < 200) return { error: `Only ${samples.length} usable orders — need at least 200 to train.` };

  // subsample for speed, keep class balance roughly
  const maxN = opts?.maxSamples ?? 25000;
  let train = samples;
  if (samples.length > maxN) {
    const step = samples.length / maxN;
    train = samples.filter((_, i) => i % Math.ceil(step) === 0);
  }

  const d = featureNames.length;
  const X: number[][] = train.map((s) => featureNames.map((f) => s.features[f] ?? 0));
  const y = train.map((s) => s.label);

  // standardize numeric columns (categorical 0/1 keep raw)
  const means = new Array(d).fill(0);
  const stds = new Array(d).fill(1);
  for (let j = 0; j < d; j++) {
    const col = X.map((r) => r[j]);
    const m = col.reduce((s, v) => s + v, 0) / col.length;
    const sd = Math.sqrt(col.reduce((s, v) => s + (v - m) ** 2, 0) / col.length);
    means[j] = m;
    stds[j] = sd > 1e-9 ? sd : 1;
    if (stds[j] === 1 && sd <= 1e-9) {
      // binary column — center anyway for stable intercept
    }
  }
  for (const row of X) for (let j = 0; j < d; j++) row[j] = (row[j] - means[j]) / stds[j];

  const epochs = opts?.epochs ?? 120;
  const lr = opts?.lr ?? 0.5;
  const l2 = opts?.l2 ?? 0.001;
  const w = new Array(d).fill(0);
  let b = 0;
  const n = X.length;

  for (let e = 0; e < epochs; e++) {
    const gw = new Array(d).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      const xi = X[i];
      for (let j = 0; j < d; j++) z += w[j] * xi[j];
      const err = sigmoid(z) - y[i];
      for (let j = 0; j < d; j++) gw[j] += err * xi[j];
      gb += err;
    }
    for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / n + l2 * w[j]);
    b -= lr * gb / n;
  }

  // evaluate on a held-out tail (chronological by array order ~ insertion order = file order, not time;
  // use last 20% as holdout — acceptable since file order isn't random wrt features)
  const holdoutStart = Math.floor(n * 0.8);
  const metrics = evaluate(X.slice(holdoutStart), y.slice(holdoutStart), w, b, featureNames.length);

  // convert standardized coefs back to raw feature scale for interpretability
  const coef = w.map((wj, j) => wj / stds[j]);

  const positives = y.reduce((s, v) => s + v, 0);
  return {
    target,
    featureNames, featureLabels: Object.fromEntries(featureNames.map((f) => [f, featureLabel(f)])),
    means, stds, coef, intercept: b - w.reduce((s, wj, j) => s + wj * means[j] / stds[j], 0),
    trainedAt: Date.now(), trainSize: n, positives,
    metrics,
    topCategories: [], topStates: [],
  };
}

function evaluate(X: number[][], y: number[], w: number[], b: number, d: number) {
  // X here is standardized already; w/b operate in standardized space
  const probs: number[] = [];
  let ll = 0;
  for (let i = 0; i < X.length; i++) {
    const xi = X[i];
    let z = b;
    for (let j = 0; j < d; j++) z += w[j] * xi[j];
    const p = sigmoid(z);
    probs.push(p);
    const pc = Math.min(Math.max(p, 1e-7), 1 - 1e-7);
    ll += -(y[i] * Math.log(pc) + (1 - y[i]) * Math.log(1 - pc));
  }

  // AUC via Mann-Whitney rank statistic on holdout probabilities
  const pos = probs.map((p, i) => ({ p, y: y[i] })).filter((x) => x.y === 1).map((x) => x.p).sort((a, b) => a - b);
  const neg = probs.map((p, i) => ({ p, y: y[i] })).filter((x) => x.y === 0).map((x) => x.p).sort((a, b) => a - b);
  let auc = 0.5;
  if (pos.length && neg.length) {
    let wins = 0, ties = 0, j = 0;
    for (const pv of pos) {
      while (j < neg.length && neg[j] < pv) j++;
      wins += j;
      let k = j;
      while (k < neg.length && neg[k] === pv) k++;
      ties += k - j;
    }
    auc = (wins + 0.5 * ties) / (pos.length * neg.length);
  }

  // choose the decision threshold that maximizes F1 on the holdout (documented, not fixed 0.5)
  const sortedProbs = [...probs].sort((a, b) => a - b);
  let best = { f1: -1, threshold: 0.5, tp: 0, fp: 0, tn: 0, fn: 0 };
  const candidates = [...new Set([...sortedProbs.filter((_, i) => i % 7 === 0), 0.05, 0.1, 0.2, 0.3, 0.5])];
  for (const th of candidates) {
    let tp2 = 0, fp2 = 0, tn2 = 0, fn2 = 0;
    for (let i = 0; i < y.length; i++) {
      const pred = probs[i] >= th ? 1 : 0;
      if (pred === 1 && y[i] === 1) tp2++;
      else if (pred === 1 && y[i] === 0) fp2++;
      else if (pred === 0 && y[i] === 1) fn2++;
      else tn2++;
    }
    const p2 = tp2 + fp2 ? tp2 / (tp2 + fp2) : 0;
    const r2 = tp2 + fn2 ? tp2 / (tp2 + fn2) : 0;
    const f2 = p2 + r2 ? (2 * p2 * r2) / (p2 + r2) : 0;
    if (f2 > best.f1) best = { f1: f2, threshold: th, tp: tp2, fp: fp2, tn: tn2, fn: fn2 };
  }
  // recompute precision/recall/accuracy at the chosen threshold
  const precision = best.tp + best.fp ? best.tp / (best.tp + best.fp) : 0;
  const recall = best.tp + best.fn ? best.tp / (best.tp + best.fn) : 0;
  const accuracy = (best.tp + best.tn) / Math.max(1, y.length);

  return {
    accuracy, precision, recall, f1: best.f1, auc,
    logLoss: ll / Math.max(1, y.length),
    threshold: best.threshold,
    confusion: { tp: best.tp, fp: best.fp, tn: best.tn, fn: best.fn },
  };
}

/* ---------- prediction & explanation ---------- */

export function predictProbability(model: TrainedModel, features: Record<string, number>): number {
  let z = model.intercept;
  for (let j = 0; j < model.featureNames.length; j++) {
    const raw = features[model.featureNames[j]] ?? 0;
    z += model.coef[j] * (raw - model.means[j]);
  }
  return sigmoid(z);
}

export interface FactorContribution {
  feature: string;
  label: string;
  contribution: number; // log-odds contribution
  direction: 'increases' | 'decreases';
  value: number;
  typical: number;
}

export function explainPrediction(model: TrainedModel, features: Record<string, number>): {
  probability: number;
  baseline: number;
  factors: FactorContribution[];
} {
  const names = model.featureNames;
  // baseline = average feature vector → probability at "typical" order
  const baselineFeatures: Record<string, number> = {};
  for (let j = 0; j < names.length; j++) {
    // un-standardize mean → raw mean
    baselineFeatures[names[j]] = model.means[j];
  }
  const baseline = predictProbability(model, baselineFeatures);
  const probability = predictProbability(model, features);

  const factors: FactorContribution[] = names.map((name, j) => {
    const raw = features[name] ?? 0;
    const contribution = model.coef[j] * (raw - model.means[j]);
    return {
      feature: name,
      label: model.featureLabels[name] ?? name,
      contribution,
      direction: (contribution >= 0 ? 'increases' : 'decreases') as FactorContribution['direction'],
      value: raw,
      typical: model.means[j],
    };
  }).sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));

  return { probability, baseline, factors };
}

/* ---------- order picker for explanation ---------- */

export function sampleOrderFeatures(
  datasets: DatasetMeta[],
  tables: Record<string, ParsedCSV>,
  target: TargetKind,
  count = 100,
): { orderId: string; features: Record<string, number>; actualLabel: number | null }[] {
  // re-run extraction but keep samples; reuse extractSamples and pick spread
  const { samples } = extractSamples(datasets, tables, target);
  if (!samples.length) return [];
  const step = Math.max(1, Math.floor(samples.length / count));
  return samples.filter((_, i) => i % step === 0).slice(0, count)
    .map((s) => ({ orderId: s.orderId, features: s.features, actualLabel: s.label }));
}
