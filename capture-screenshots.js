import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
  const screenshotsDir = path.join(__dirname, 'screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  console.log('🚀 Starting screenshot capture...');
  console.log('⚠️  Make sure the dev server is running: npm run dev');
  console.log('⚠️  Make sure data is imported via the Datasets page\n');

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  for (const { path: route, name } of pages) {
    try {
      console.log(`📸 Capturing ${name}...`);
      await page.goto(`http://localhost:5173${route}`, {
        waitUntil: 'networkidle0',
        timeout: 30000
      });

      // Wait a bit for any animations to settle
      await new Promise(resolve => setTimeout(resolve, 1000));

      await page.screenshot({
        path: path.join(screenshotsDir, `${name}.png`),
        fullPage: true
      });
      console.log(`✅ ${name} captured`);
    } catch (error) {
      console.error(`❌ Failed to capture ${name}:`, error.message);
    }
  }

  await browser.close();
  console.log('\n🎉 All screenshots captured!');
  console.log('📁 Check the screenshots/ folder');
})();
