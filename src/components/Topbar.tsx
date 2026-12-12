import { useEffect, useState } from 'react';
import { Search, Bell, ChevronDown, Menu } from 'lucide-react';
import { useDatasets } from '../lib/store';
import { loadPrefs } from '../lib/prefs';

interface Props {
  onMenuClick: () => void;
}

export default function Topbar({ onMenuClick }: Props) {
  const { datasets, activeId, setActive } = useDatasets();
  const [query, setQuery] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [displayName, setDisplayName] = useState(loadPrefs().displayName);
  useEffect(() => { setDisplayName(loadPrefs().displayName); }, []);

  return (
    <header className="topbar">
      <button className="icon-btn menu-toggle" onClick={onMenuClick} aria-label="Open menu">
        <Menu size={18} />
      </button>

      <div className="search-box">
        <Search size={16} />
        <input
          type="text"
          placeholder="Search orders, products, customers…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <select
        className="dataset-select"
        value={activeId ?? ''}
        onChange={(e) => setActive(e.target.value || null)}
        aria-label="Active dataset"
      >
        {datasets.length === 0 && <option value="">No dataset imported</option>}
        {datasets.map((d) => (
          <option key={d.id} value={d.id}>{d.fileName}</option>
        ))}
      </select>

      <div className="topbar-right">
        <button className="icon-btn" aria-label="Notifications">
          <Bell size={18} />
          <span className="dot" />
        </button>

        <div style={{ position: 'relative' }}>
          <button className="profile-btn" onClick={() => setProfileOpen((v) => !v)}>
            <div className="avatar">{displayName.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase() || 'U'}</div>
            <div className="name">
              <b>{displayName || 'User'}</b>
            </div>
            <ChevronDown size={14} />
          </button>
          {profileOpen && (
            <div
              style={{
                position: 'absolute', right: 0, top: '110%',
                background: '#fff', border: '1px solid var(--border)',
                borderRadius: 12, boxShadow: '0 8px 30px rgba(15,31,61,0.14)',
                minWidth: 190, padding: 6, zIndex: 50,
              }}
            >
              {[['Profile', 'Manage account'], ['Preferences', 'App settings'], ['Sign out', '']].map(([t, s]) => (
                <button
                  key={t}
                  onClick={() => setProfileOpen(false)}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left',
                    padding: '9px 12px', border: 'none', background: 'none',
                    borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13,
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = '#f4f7fc')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
                >
                  <b style={{ display: 'block', color: 'var(--text)' }}>{t}</b>
                  {s && <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{s}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
