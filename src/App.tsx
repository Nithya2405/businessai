import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { DatasetProvider } from './lib/store';
import Layout from './components/Layout';
import Overview from './pages/Overview';
import Datasets from './pages/Datasets';
import DataExplorer from './pages/DataExplorer';
import KpiAnalytics from './pages/KpiAnalytics';
import Forecasting from './pages/Forecasting';
import AnomalyDetection from './pages/AnomalyDetection';
import DeliveryIntelligence from './pages/DeliveryIntelligence';
import ExplainableAI from './pages/ExplainableAI';
import Recommendations from './pages/Recommendations';
import ModelEvaluation from './pages/ModelEvaluation';
import Settings from './pages/Settings';

export default function App() {
  return (
    <BrowserRouter>
      <DatasetProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Overview />} />
          <Route path="datasets" element={<Datasets />} />
          <Route path="data-explorer" element={<DataExplorer />} />
          <Route path="kpi-analytics" element={<KpiAnalytics />} />
          <Route path="forecasting" element={<Forecasting />} />
          <Route path="anomaly-detection" element={<AnomalyDetection />} />
          <Route path="delivery-intelligence" element={<DeliveryIntelligence />} />
          <Route path="explainable-ai" element={<ExplainableAI />} />
          <Route path="recommendations" element={<Recommendations />} />
          <Route path="model-evaluation" element={<ModelEvaluation />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
      </DatasetProvider>
    </BrowserRouter>
  );
}
