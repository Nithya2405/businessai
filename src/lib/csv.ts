// CSV parsing and validation utilities for Olist dataset files.

export interface ParsedCSV {
  headers: string[];
  rows: string[][];
}

/** Parse CSV text into headers + row arrays. Handles quoted fields, escaped quotes, CRLF. */
export function parseCSV(text: string): ParsedCSV {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  let i = 0;
  const n = text.length;

  const pushField = () => { row.push(field); field = ''; };
  const pushRow = () => {
    pushField();
    // skip fully empty trailing row
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };

  // Strip BOM
  if (text.charCodeAt(0) === 0xfeff) i = 1;

  while (i < n) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { inQuotes = true; i++; continue; }
    if (c === ',') { pushField(); i++; continue; }
    if (c === '\n') { pushRow(); i++; continue; }
    if (c === '\r') { i++; continue; } // handled with \n; lone \r tolerated
    field += c; i++;
  }
  if (field !== '' || row.length > 0) pushRow();

  if (rows.length === 0) return { headers: [], rows: [] };
  const headers = rows[0].map((h) => h.trim());
  return { headers, rows: rows.slice(1) };
}

/** Known required headers per Olist source file (matched by filename). */
export const OLIST_SCHEMAS: Record<string, string[]> = {
  'olist_orders_dataset.csv': [
    'order_id', 'customer_id', 'order_status', 'order_purchase_timestamp',
    'order_approved_at', 'order_delivered_carrier_date',
    'order_delivered_customer_date', 'order_estimated_delivery_date',
  ],
  'olist_order_items_dataset.csv': [
    'order_id', 'order_item_id', 'product_id', 'seller_id',
    'shipping_limit_date', 'price', 'freight_value',
  ],
  'olist_customers_dataset.csv': [
    'customer_id', 'customer_unique_id', 'customer_city', 'customer_state',
  ],
  'olist_products_dataset.csv': [
    'product_id', 'product_category_name',
  ],
  'olist_sellers_dataset.csv': [
    'seller_id', 'seller_zip_code_prefix', 'seller_city', 'seller_state',
  ],
  'olist_order_payments_dataset.csv': [
    'order_id', 'payment_sequential', 'payment_type', 'payment_installments', 'payment_value',
  ],
  'olist_order_reviews_dataset.csv': [
    'review_id', 'order_id', 'review_score', 'review_comment_title',
    'review_comment_message', 'review_creation_date', 'review_answer_timestamp',
  ],
  'olist_geolocation_dataset.csv': [
    'geolocation_zip_code_prefix', 'geolocation_lat', 'geolocation_lng',
    'geolocation_city', 'geolocation_state',
  ],
  'product_category_name_translation.csv': [
    'product_category_name', 'product_category_name_english',
  ],
};

export const MAX_FILE_SIZE = 250 * 1024 * 1024; // 250 MB

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  headers: string[];
  rowCount: number;
  knownTable: string | null;
}

/** Validate a CSV File object: encoding, headers, duplicates, size, malformed rows, missing values. */
export async function validateCSVFile(file: File): Promise<ValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (file.size === 0) {
    return { ok: false, errors: ['File is empty (0 bytes).'], warnings, headers: [], rowCount: 0, knownTable: null };
  }
  if (file.size > MAX_FILE_SIZE) {
    return { ok: false, errors: [`File exceeds the 250 MB limit (${(file.size / 1048576).toFixed(1)} MB).`], warnings, headers: [], rowCount: 0, knownTable: null };
  }
  if (!file.name.toLowerCase().endsWith('.csv')) {
    errors.push('File is not a .csv file.');
  }

  const buf = await file.arrayBuffer();
  // Encoding check: reject obvious UTF-16 (null bytes interleaved) and non-UTF8
  const bytes = new Uint8Array(buf.slice(0, 4096));
  let nulls = 0;
  for (const b of bytes) if (b === 0) nulls++;
  if (nulls > bytes.length * 0.2) {
    errors.push('File appears to be UTF-16 or binary encoded. Please export as UTF-8 CSV.');
    return { ok: false, errors, warnings, headers: [], rowCount: 0, knownTable: null };
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  const { headers, rows } = parseCSV(text);

  if (headers.length === 0) {
    errors.push('No header row found — the file does not look like a CSV.');
    return { ok: false, errors, warnings, headers, rowCount: rows.length, knownTable: null };
  }
  if (headers.every((h) => h === '')) {
    errors.push('Header row is empty.');
    return { ok: false, errors, warnings, headers, rowCount: rows.length, knownTable: null };
  }

  // Duplicate headers
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const h of headers) {
    const k = h.toLowerCase();
    if (seen.has(k)) dupes.add(h);
    seen.add(k);
  }
  if (dupes.size > 0) {
    errors.push(`Duplicate header(s) found: ${[...dupes].join(', ')}.`);
  }

  // Malformed rows: column count mismatch vs header count (sample up to 5000 rows)
  const width = headers.length;
  const sample = rows.slice(0, 5000);
  let malformed = 0;
  for (const r of sample) {
    if (r.length !== width) malformed++;
  }
  const malformedRatio = sample.length ? malformed / sample.length : 0;
  if (malformed > 0 && malformedRatio > 0.02) {
    errors.push(`${malformed} of first ${sample.length} rows have ${malformedRatio > 0.5 ? 'wrong' : 'inconsistent'} column counts (expected ${width}). File may be malformed.`);
  } else if (malformed > 0) {
    warnings.push(`${malformed} row(s) have inconsistent column counts; they will be skipped during analysis.`);
  }

  // Missing values check on key columns (sample)
  const keyCols = headers
    .map((h, idx) => ({ h: h.toLowerCase(), idx }))
    .filter(({ h }) => ['order_id', 'product_id', 'customer_id', 'seller_id', 'review_score', 'price', 'payment_value'].includes(h));
  for (const { h, idx } of keyCols.slice(0, 3)) {
    let missing = 0;
    const lim = Math.min(rows.length, 20000);
    for (let r = 0; r < lim; r++) {
      const v = rows[r][idx];
      if (v === undefined || v.trim() === '') missing++;
    }
    if (lim > 0 && missing / lim > 0.5) {
      warnings.push(`Column "${h}" is empty in over 50% of sampled rows.`);
    }
  }

  // Known Olist schema check
  const knownTable = OLIST_SCHEMAS[file.name] ? file.name.replace('.csv', '') : null;
  if (knownTable) {
    const required = OLIST_SCHEMAS[file.name];
    const lower = new Set(headers.map((h) => h.toLowerCase()));
    const missing = required.filter((r) => !lower.has(r));
    if (missing.length > 0) {
      errors.push(`Missing required column(s) for ${file.name}: ${missing.join(', ')}.`);
    }
  } else {
    warnings.push(`"${file.name}" does not match a known Olist table name — it will be imported as a generic dataset.`);
  }

  if (rows.length === 0) {
    errors.push('File contains a header but no data rows.');
  }

  return { ok: errors.length === 0, errors, warnings, headers, rowCount: rows.length, knownTable };
}

/** Read a file's text once; used by the store after validation. */
export async function readFileText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  return new TextDecoder('utf-8', { fatal: false }).decode(buf);
}
