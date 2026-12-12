import {
  LayoutDashboard, Database, Table2, BarChart3, TrendingUp,
  AlertTriangle, Truck, BrainCircuit, Lightbulb, ClipboardCheck, Settings,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', path: '/', icon: LayoutDashboard },
  { label: 'Datasets', path: '/datasets', icon: Database },
  { label: 'Data Explorer', path: '/data-explorer', icon: Table2 },
  { label: 'KPI Analytics', path: '/kpi-analytics', icon: BarChart3 },
  { label: 'Forecasting', path: '/forecasting', icon: TrendingUp },
  { label: 'Anomaly Detection', path: '/anomaly-detection', icon: AlertTriangle },
  { label: 'Delivery Intelligence', path: '/delivery-intelligence', icon: Truck },
  { label: 'Explainable AI', path: '/explainable-ai', icon: BrainCircuit },
  { label: 'Recommendations', path: '/recommendations', icon: Lightbulb },
  { label: 'Model Evaluation', path: '/model-evaluation', icon: ClipboardCheck },
  { label: 'Settings', path: '/settings', icon: Settings },
];
