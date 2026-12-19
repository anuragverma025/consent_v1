import type { TabId } from '../types/privacy';

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: 'consent', label: 'Consent & Enforcement' },
  { id: 'erasure', label: 'Data Lineage & Erasure' },
  { id: 'breach', label: 'Breach Detection' },
  { id: 'scope', label: 'Scope & Limitations' },
  { id: 'arch', label: 'Architecture & Flow' },
];

export function Sidebar({ activeTab, onSelectTab }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div>
        <div className="brand">
          <div className="brand-mark">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
          </div>
          <div>
            <div className="brand-title">Privacy Governance</div>
            <div className="brand-sub">Beyond Eternity &bull; PS 6</div>
          </div>
        </div>

        <div className="nav-label">Modules</div>
        <div className="tabs">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={`tab ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="sidebar-footer">
        <div className="proxy-status">
          <span className="dot" /> Proxy :8080 &rarr; app.py :8000
        </div>
        <div>
          Connected to live <code>shop.db</code>, <code>logs/</code>, and <code>data/</code>.
        </div>
      </div>
    </aside>
  );
}
