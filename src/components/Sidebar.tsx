import { NavLink } from 'react-router-dom';
import { NAV_ITEMS } from '../lib/nav';
import { X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function Sidebar({ open, onClose }: Props) {
  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="sidebar-logo">
        <div className="logo-mark">B</div>
        <div>
          BusinessAI
          <small>PREDICTIVE ANALYTICS</small>
        </div>
        <button className="sidebar-close" onClick={onClose} aria-label="Close menu">
          <X size={18} />
        </button>
      </div>

      <nav className="sidebar-nav" onClick={() => window.innerWidth <= 900 && onClose()}>
        <div className="nav-section">Analytics</div>
        {NAV_ITEMS.slice(0, 4).map((item) => (
          <SidebarLink key={item.path} {...item} />
        ))}
        <div className="nav-section">Intelligence</div>
        {NAV_ITEMS.slice(4, 8).map((item) => (
          <SidebarLink key={item.path} {...item} />
        ))}
        <div className="nav-section">Insights</div>
        {NAV_ITEMS.slice(8).map((item) => (
          <SidebarLink key={item.path} {...item} />
        ))}
      </nav>

      <div className="sidebar-promo">
        <strong>Smarter Decisions.</strong>
        Stronger Business.
        <div style={{ marginTop: 8, fontSize: 11, color: '#8fa3c8' }}>
          AI-powered forecasting, anomaly detection and delivery intelligence for Olist operations.
        </div>
      </div>

      <div className="sidebar-version">BusinessAI v1.0.0 · Altrusity Innovation</div>
    </aside>
  );
}

function SidebarLink({ label, path, icon: Icon }: { label: string; path: string; icon: LucideIcon }) {
  return (
    <NavLink
      to={path}
      end={path === '/'}
      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
    >
      <Icon size={18} strokeWidth={2} />
      <span>{label}</span>
    </NavLink>
  );
}
