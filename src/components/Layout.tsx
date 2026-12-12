import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import { applyDensity, loadPrefs } from '../lib/prefs';

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEffect(() => { applyDensity(loadPrefs().density); }, []);

  return (
    <div className="app-shell">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="main-col">
        <Topbar onMenuClick={() => setSidebarOpen(true)} />
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
