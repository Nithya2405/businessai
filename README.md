# BusinessAI — Predictive AI & Anomaly Detection for Business Operations

> Enterprise-grade analytics dashboard built on the Olist Brazilian E-Commerce Public Dataset. All analytics run in-browser — no backend, no external APIs, no paid services.

![BusinessAI Overview](screenshots/overview.png)

## 🚀 Features

### Core Analytics
- **Overview Dashboard**: Real-time KPIs (orders, revenue, delivery time, review scores), trends, and actionable insights
- **Data Explorer**: Table view with filters, visual explorer with custom charts, and comprehensive data profiling
- **KPI Analytics**: 8 documented KPIs with formulas, multi-dimensional filters, and interactive visualizations

### Predictive Intelligence
- **Forecasting**: Holt linear exponential smoothing with chronological train/test splits, confidence intervals, and honest baseline comparison
- **Anomaly Detection**: IQR, Z-score, and Isolation Forest methods with severity labeling and detailed explanations
- **Delivery Intelligence**: Historical delivery analysis, on-time rate tracking, delay distribution, and regional/seller performance breakdowns

### Explainable AI
- **Logistic Regression**: In-browser training with placement-time features only (no data leakage)
- **Factor Explanations**: Per-order probability with feature contributions and direction
- **Model Evaluation**: Accuracy, precision, recall, F1, AUC, log loss with confusion matrix and run history

### Recommendations
- **Evidence-Based Actions**: Recommendations generated from computed metrics (delivery, seller, category, cancellation)
- **Priority System**: High, medium, low priority with supporting evidence and suggested actions
- **Acknowledgment Tracking**: Dismiss or acknowledge recommendations with persistent state

### Data Management
- **Dataset Upload**: Drag-and-drop CSV import with validation (encoding, headers, duplicates, malformed rows)
- **Persistence**: IndexedDB for datasets, localStorage for preferences and run history
- **Preview & Delete**: Preview any dataset before deletion with confirmation

## 📸 Screenshots

### Overview Dashboard
![Overview](screenshots/overview.png)
The main dashboard shows 6 key KPIs, sales and orders trends, order status distribution, top product categories, delivery performance, and recent activity.

### Dataset Management
![Datasets](screenshots/datasets.png)
Upload, validate, preview, and manage your Olist CSV files. All datasets persist in IndexedDB.

### Data Explorer
![Data Explorer](screenshots/data-explorer.png)
Explore data through table view with filters, visual explorer with custom charts, and comprehensive data profiling.

### KPI Analytics
![KPI Analytics](screenshots/kpi-analytics.png)
Detailed KPI tracking with documented formulas, multi-dimensional filters, and interactive visualizations.

### Forecasting
![Forecasting](screenshots/forecasting.png)
Time-series forecasting with Holt exponential smoothing, chronological validation, and confidence intervals.

### Anomaly Detection
![Anomaly Detection](screenshots/anomaly-detection.png)
Detect anomalies using IQR, Z-score, or Isolation Forest with severity labeling and detailed explanations.

### Delivery Intelligence
![Delivery Intelligence](screenshots/delivery-intelligence.png)
Historical delivery analysis with on-time rate tracking, delay distribution, and regional/seller performance.

### Explainable AI
![Explainable AI](screenshots/explainable-ai.png)
Logistic regression with per-order factor explanations, feature importance, and confusion matrix.

### Recommendations
![Recommendations](screenshots/recommendations.png)
Evidence-based business recommendations with priority system and acknowledgment tracking.

### Model Evaluation
![Model Evaluation](screenshots/model-evaluation.png)
View trained model metrics, confusion matrix, and complete run history.

### Settings
![Settings](screenshots/settings.png)
Configure profile, application preferences, model defaults, and dataset behavior.

## 🛠️ Tech Stack

- **Frontend**: Vite + React 19 + TypeScript
- **Routing**: React Router (11 routes)
- **Visualizations**: Recharts
- **Persistence**: IndexedDB (datasets), localStorage (preferences, run history)
- **ML/Analytics**: In-browser logistic regression, Holt exponential smoothing, Isolation Forest
- **Data Processing**: Native CSV parsing with validation

## 📦 Installation

```bash
# Clone the repository
git clone <repository-url>
cd businessai

# Install dependencies
npm install

# Start development server
npm run dev
# Open http://localhost:5173

# Build for production
npm run build
# Output: dist/
```

## 📊 Data Import

### Required Files
Download the 9 Olist CSV files from the official source:
- [Kaggle: Olist Brazilian E-Commerce Public Dataset](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)
- [GitHub Mirror: olist/work-at-olist-data](https://github.com/olist/work-at-olist-data)

### Files Needed
```
olist_orders_dataset.csv
olist_order_items_dataset.csv
olist_customers_dataset.csv
olist_products_dataset.csv
olist_sellers_dataset.csv
olist_order_payments_dataset.csv
olist_order_reviews_dataset.csv
olist_geolocation_dataset.csv
product_category_name_translation.csv
```

### Import Steps
1. Navigate to **Datasets** page
2. Click **Browse Files** or drag-and-drop CSVs
3. Wait for validation and import
4. Datasets persist in IndexedDB (survives page refresh)

### Validation
- CSV encoding check (UTF-8)
- Required headers verification
- Duplicate header detection
- Malformed row detection
- Empty file rejection
- File size limits

## 📄 Page Guide

### Overview
- **Welcome Banner**: Active dataset information
- **KPI Cards**: Total Orders, Delivered, Cancelled, Revenue, Avg Delivery Time, Avg Review Score
- **Charts**: Sales & Orders Trend, Order Status Distribution
- **Insights**: Key findings, Top Categories, Delivery Performance, Recent Activity
- **Filters**: Date range selector

### Datasets
- **Upload**: Drag-and-drop or browse files
- **Validation**: Real-time validation with error messages
- **Preview**: View first 100 rows of any dataset
- **Delete**: Remove datasets with confirmation
- **Metadata**: File size, row count, import date, validation status

### Data Explorer
- **Table View**: Sortable columns, pagination, search, date/status/category/seller filters
- **Visual Explorer**: Select X/Y axes, aggregation method, chart type (bar, line, pie, donut, histogram, scatter)
- **Data Profile**: Row/column counts, data types, missing values, duplicates, numeric summaries, quality warnings

### KPI Analytics
- **KPI Cards**: 8 documented KPIs with formulas
- **Filters**: Date range, order status, product category, seller
- **Charts**: Revenue Trend, Orders Trend, Status Distribution, Category Performance, Monthly Comparison, Delivery Performance

### Forecasting
- **KPI Selector**: Orders or revenue
- **Frequency**: Daily, weekly, monthly
- **Horizon**: 1-12 periods ahead
- **Method**: Holt linear exponential smoothing
- **Validation**: Chronological 75/25 train/test split
- **Metrics**: MAE, RMSE, MAPE (suppressed when inappropriate)
- **History**: All forecast runs saved and viewable

### Anomaly Detection
- **Methods**: IQR (interquartile range), Z-score, Isolation Forest
- **Metrics**: Orders, revenue, delivery time, review scores
- **Sensitivity**: Adjustable threshold controls
- **Output**: Trend chart with anomaly markers, results table with severity, detail view per anomaly
- **History**: All detection runs saved

### Delivery Intelligence
- **Analysis**: Historical delivery performance (not prediction)
- **Definitions**: Late = delivered after estimated; Delay = purchase to delivery
- **Visualizations**: Monthly trend, on-time/late distribution, delay histogram
- **Breakdowns**: By customer state, by seller
- **Table**: Most delayed orders with details

### Explainable AI
- **Model**: Logistic regression with L2 regularization
- **Features**: 28 placement-time features (no delivery/review leakage)
- **Training**: Standardized numeric features, categorical encodings, 120 epochs
- **Output**: Per-order probability, factor contributions, confusion matrix
- **Metrics**: Accuracy, precision, recall, F1, AUC, log loss
- **History**: All model runs saved

### Recommendations
- **Engine**: Rule-based over computed metrics
- **Categories**: Delivery, Seller, Category, Customer Experience, Cancellation, Revenue
- **Content**: Priority, evidence bullets, suggested actions
- **State**: Acknowledge/dismiss persistence

### Model Evaluation
- **Metrics**: Accuracy, precision, recall, F1, AUC, log loss
- **Visualization**: Confusion matrix
- **History**: All model runs with training info
- **Selection**: Compare different runs

### Settings
- **Profile**: Name, email (feeds topbar)
- **Preferences**: Density toggle, default forecast frequency, auto-select dataset
- **Notifications**: Email digest, anomaly alerts, forecast ready
- **Model Config**: Default horizon, method, sensitivity
- **Dataset**: Auto-select first, validation behavior
- **About**: Version, dataset attribution

## 🏗️ Architecture

```
businessai/
├── src/
│   ├── components/       # Layout, Sidebar, Topbar, UI components
│   ├── lib/              # Analytics, forecasting, anomaly, models, persistence
│   ├── pages/            # 11 page components
│   ├── App.tsx           # Router & layout
│   └── index.css         # Design system
├── data/                 # Olist CSVs (not bundled)
└── dist/                 # Production build
```

### Key Libraries
- `analytics.ts`: Overview KPI computation
- `kpi.ts`: KPI Analytics formulas
- `explorer.ts`: Data profiling and aggregation
- `forecast.ts`: Holt exponential smoothing
- `anomaly.ts`: IQR, Z-score, Isolation Forest
- `delivery.ts`: Delivery analysis
- `model.ts`: Logistic regression
- `recommendations.ts`: Rule engine
- `store.tsx`: IndexedDB dataset management
- `csv.ts`: CSV parsing and validation
- `prefs.ts`: localStorage preferences

## 🎨 Design System

- **Sidebar**: Dark navy (`#0a1b33`) with gradient
- **Workspace**: Light blue-gray (`#f4f7fb`)
- **Primary**: Bright blue (`#2563eb`)
- **Secondary**: Purple (`#7c3aed`)
- **KPI Cards**: Pastel variants (blue, purple, green, amber, red)
- **Typography**: Inter font family
- **Radius**: 14px (cards), 9px (buttons)
- **Shadows**: Subtle, professional

## 🚢 Deployment

### Free Hosting Options

#### Vercel
```bash
npm run build
vercel deploy dist
```

#### Netlify
```bash
npm run build
netlify deploy --prod --dir=dist
```

#### GitHub Pages
```bash
npm run build
# Push dist/ to gh-pages branch
```

### Important Notes
- Build produces static `dist/` (~270 KB gzip)
- No backend required
- No API keys needed
- Users upload CSVs at runtime (not bundled)
- All data processing is client-side

## ⚖️ Honest Metrics Policy

- **No fabricated data**: Every number is computed from imported CSVs
- **No simulated results**: All metrics come from real model runs
- **MAPE suppression**: Hidden when denominators are near zero to avoid misleading values
- **Chronological splits**: Time-series forecasts use chronological train/test, not random
- **No data leakage**: Delivery/review outcomes never used as placement-time features
- **Baseline comparison**: Forecasts compared against simple persistence baseline
- **Run history**: All forecast, anomaly, and model runs are persisted and viewable

## 📜 License & Attribution

### Application License
MIT License — See LICENSE file for details.

### Data License
Olist Brazilian E-Commerce Public Dataset is licensed under **CC BY-NC-SA 4.0**.
- Source: https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce
- Attribution: Olist Store
- License: https://creativecommons.org/licenses/by-nc-sa/4.0/

### Libraries
- React: MIT
- Recharts: MIT
- Lucide React: MIT
- Vite: MIT

## 🤝 Contributing

This is a demonstration project for the Altrusity Innovation selection process. While contributions are welcome, the primary goal is to showcase:

- Professional UI/UX design
- Real data processing
- Honest analytics
- Free-tier deployment

## 📞 Support

For questions or issues:
- Open an issue on GitHub
- Review the inline code documentation
- Check the honest-metrics policy for expected behavior

## 🎯 Built For

**Altrusity Innovation Selection Process — Round 2**

BusinessAI demonstrates:
- ✅ Professional enterprise SaaS design
- ✅ Real-time analytics on actual e-commerce data
- ✅ Predictive modeling with honest validation
- ✅ Explainable AI with factor contributions
- ✅ Free-tier deployment readiness
- ✅ No paid dependencies or APIs

---

**System Status**: Online | **Last Updated**: 2025
