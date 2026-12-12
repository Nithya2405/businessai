// Placeholder dataset registry until real uploads are implemented (Stage 2).
export interface DatasetInfo {
  id: string;
  name: string;
  file: string;
  rows: number | null;
}

export const DATASETS: DatasetInfo[] = [
  { id: 'olist_orders_dataset', name: 'Orders', file: 'olist_orders_dataset.csv', rows: null },
  { id: 'olist_order_items_dataset', name: 'Order Items', file: 'olist_order_items_dataset.csv', rows: null },
  { id: 'olist_customers_dataset', name: 'Customers', file: 'olist_customers_dataset.csv', rows: null },
  { id: 'olist_products_dataset', name: 'Products', file: 'olist_products_dataset.csv', rows: null },
  { id: 'olist_sellers_dataset', name: 'Sellers', file: 'olist_sellers_dataset.csv', rows: null },
  { id: 'olist_order_payments_dataset', name: 'Payments', file: 'olist_order_payments_dataset.csv', rows: null },
  { id: 'olist_order_reviews_dataset', name: 'Reviews', file: 'olist_order_reviews_dataset.csv', rows: null },
  { id: 'olist_geolocation_dataset', name: 'Geolocation', file: 'olist_geolocation_dataset.csv', rows: null },
  { id: 'product_category_name_translation', name: 'Category Translation', file: 'product_category_name_translation.csv', rows: null },
];
