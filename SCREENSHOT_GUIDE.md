# Screenshot Guide

This guide explains how to capture screenshots for the BusinessAI README.

> **Note**: Screenshots have already been captured and are in the `screenshots/` folder. Use this guide if you need to regenerate them.

## How to Take Screenshots

### Option 1: Using the Browser Dev Server
1. Ensure the dev server is running: `npm run dev`
2. Open http://localhost:5173 in your browser
3. Navigate to each page listed below
4. Take a screenshot (full page recommended)
5. Save to `screenshots/` folder with the filename indicated

### Option 2: Using the Production Build
1. Build the app: `npm run build`
2. Serve the dist folder: `npx serve dist` or `python -m http.server -d dist`
3. Open the local URL in your browser
4. Take screenshots as above

## Required Screenshots

| Filename | Page URL | Description |
|----------|----------|-------------|
| `overview.png` | http://localhost:5173/ | Main dashboard with KPIs, trends, and insights |
| `datasets.png` | http://localhost:5173/datasets | Dataset upload and management page |
| `data-explorer.png` | http://localhost:5173/data-explorer | Table view, visual explorer, and data profile |
| `kpi-analytics.png` | http://localhost:5173/kpi-analytics | KPI tracking with filters and charts |
| `forecasting.png` | http://localhost:5173/forecasting | Forecasting with confidence intervals |
| `anomaly-detection.png` | http://localhost:5173/anomaly-detection | Anomaly detection with severity labels |
| `delivery-intelligence.png` | http://localhost:5173/delivery-intelligence | Delivery analysis and performance |
| `explainable-ai.png` | http://localhost:5173/explainable-ai | Logistic regression with factor explanations |
| `recommendations.png` | http://localhost:5173/recommendations | Evidence-based recommendations |
| `model-evaluation.png` | http://localhost:5173/model-evaluation | Model metrics and confusion matrix |
| `settings.png` | http://localhost:5173/settings | Profile and application preferences |

## Tips for Good Screenshots

1. **Full Page**: Capture the entire page, not just the viewport
2. **Data Loaded**: Import the Olist datasets first so the screenshots show real data
3. **Consistent Size**: Use the same browser window size for all screenshots (e.g., 1440x900)
4. **Dark Mode**: The app uses a light theme by default — screenshots should reflect this
5. **No DevTools**: Close browser dev tools before capturing

## Quick Script (macOS/Linux)

```bash
# After importing data, run this to capture all pages
pages=(
  "/"
  "/datasets"
  "/data-explorer"
  "/kpi-analytics"
  "/forecasting"
  "/anomaly-detection"
  "/delivery-intelligence"
  "/explainable-ai"
  "/recommendations"
  "/model-evaluation"
  "/settings"
)

names=(
  "overview"
  "datasets"
  "data-explorer"
  "kpi-analytics"
  "forecasting"
  "anomaly-detection"
  "delivery-intelligence"
  "explainable-ai"
  "recommendations"
  "model-evaluation"
  "settings"
)

for i in "${!pages[@]}"; do
  echo "Capturing ${names[$i]}..."
  # Use your preferred screenshot tool here
  # For example with Puppeteer:
  # node capture-screenshot.js "http://localhost:5173${pages[$i]}" "screenshots/${names[$i]}.png"
done
```

## Automated Screenshot Capture (Optional)

If you have Puppeteer installed, you can use this script:

```javascript
// capture-screenshots.js
const puppeteer = require('puppeteer');
const fs = require('fs');

const pages = [
  { path: '/', name: 'overview' },
  { path: '/datasets', name: 'datasets' },
  { path: '/data-explorer', name: 'data-explorer' },
  { path: '/kpi-analytics', name: 'kpi-analytics' },
  { path: '/forecasting', name: 'forecasting' },
  { path: '/anomaly-detection', name: 'anomaly-detection' },
  { path: '/delivery-intelligence', name: 'delivery-intelligence' },
  { path: '/explainable-ai', name: 'explainable-ai' },
  { path: '/recommendations', name: 'recommendations' },
  { path: '/model-evaluation', name: 'model-evaluation' },
  { path: '/settings', name: 'settings' },
];

(async () => {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  for (const { path, name } of pages) {
    await page.goto(`http://localhost:5173${path}`, { waitUntil: 'networkidle0' });
    await page.screenshot({ path: `screenshots/${name}.png`, fullPage: true });
    console.log(`Captured ${name}`);
  }

  await browser.close();
})();
```

Run with:
```bash
npm install puppeteer
node capture-screenshots.js
```

## After Capturing

1. Ensure all screenshots are in the `screenshots/` folder
2. Verify filenames match the README references
3. Test the README by opening it in a markdown viewer
4. Commit the screenshots to your repository
