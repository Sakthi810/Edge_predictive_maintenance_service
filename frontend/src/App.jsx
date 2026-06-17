import { useState, useEffect } from "react";
import PredictionForm from "./components/PredictionForm";
import './App.css';

function useLiveStats() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = () => {
    fetch("http://localhost:8000/history/stats")
      .then(r => r.ok ? r.json() : null)
      .then(data => { setStats(data); setLoading(false); })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    fetchStats();
    const t = setInterval(fetchStats, 30000);
    return () => clearInterval(t);
  }, []);

  return { stats, loading, fetchStats };
}

function buildKpis(stats, loading) {
  if (loading) return Array(4).fill({ label: "…", value: "—", sub: "", skeleton: true });
  if (!stats || !stats.total) {
    return [
      { label: "Total Predictions", value: "0",    sub: "No data yet",        icon: "📊" },
      { label: "Failures Detected", value: "0",    sub: "No failures logged",  icon: "🔴", cls: "" },
      { label: "Warnings Issued",   value: "0",    sub: "No warnings logged",  icon: "🟡" },
      { label: "Avg Failure Prob",  value: "—",    sub: "Awaiting predictions", icon: "📈" },
    ];
  }
  const failRate = stats.total > 0
    ? ((stats.failures / stats.total) * 100).toFixed(1)
    : "0.0";
  const last = stats.last_prediction
    ? new Date(stats.last_prediction).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "—";
  return [
    {
      label: "Total Predictions",
      value: stats.total?.toLocaleString() ?? "0",
      sub: `Last at ${last}`,
      icon: "📊",
    },
    {
      label: "Failures Detected",
      value: stats.failures?.toLocaleString() ?? "0",
      sub: `${failRate}% failure rate`,
      icon: "🔴",
      cls: stats.failures > 0 ? "c-danger" : "",
    },
    {
      label: "Warnings Issued",
      value: stats.warnings?.toLocaleString() ?? "0",
      sub: "Maintenance recommended",
      icon: "🟡",
      cls: stats.warnings > 0 ? "c-warning" : "",
    },
    {
      label: "Avg Failure Prob",
      value: stats.avg_probability != null ? `${stats.avg_probability}%` : "—",
      sub: "Across all predictions",
      icon: "📈",
      cls: stats.avg_probability >= 50 ? "c-danger" : stats.avg_probability >= 25 ? "c-warning" : "c-success",
    },
  ];
}

function LiveClock() {
  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="topbar-clock">
      <span className="topbar-time">
        {time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
      </span>
      <span className="topbar-date">
        {time.toLocaleDateString([], { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}
      </span>
    </div>
  );
}

const NAV_ITEMS = [
  {
    label: "Single Prediction",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z"/>
      </svg>
    ),
  },
  {
    label: "Batch Analysis",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
      </svg>
    ),
  },
  {
    label: "Live Monitor",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
      </svg>
    ),
  },
  {
    label: "History",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
      </svg>
    ),
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState("Single Prediction");
  const { stats, loading, fetchStats } = useLiveStats();
  const kpis = buildKpis(stats, loading);

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("theme") || "dark";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  const tabId = {
    "Single Prediction": "single",
    "Batch Analysis":    "batch",
    "Live Monitor":      "sim",
    "History":           "history",
  };

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
            </svg>
          </div>
          <div>
            <div className="sidebar-title">EdgePM</div>
            <div className="sidebar-sub">Predictive Maintenance</div>
          </div>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-section-label">Navigation</div>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map(item => (
            <button
              key={item.label}
              className={`sidebar-item ${activeTab === item.label ? "active" : ""}`}
              onClick={() => setActiveTab(item.label)}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-status">
            <span className="status-dot" />
            System Online
          </div>
          <div className="sidebar-status-sub">All services operational</div>
        </div>
      </aside>

      {/* Main area */}
      <div className="main-area">
        {/* Top bar */}
        <header className="topbar">
          <div className="topbar-left">
            <span className="topbar-breadcrumb">
              Dashboard
              <span className="topbar-sep">/</span>
            </span>
            <span className="topbar-page">Equipment Health Monitor</span>
          </div>
          <div className="topbar-right">
            <LiveClock />
            <div className="topbar-divider" />
            <button
              onClick={() => setTheme(t => t === "dark" ? "light" : "dark")}
              className="theme-toggle-btn"
              title={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
            >
              {theme === "dark" ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>
              )}
            </button>
            <div className="topbar-divider" />
            <span className="online-badge">
              <span className="online-dot" />
              Online
            </span>
          </div>
        </header>

        {/* KPI bar — live stats */}
        <div className="kpi-bar">
          {kpis.map((k, i) => (
            <div key={i} className={`kpi-cell ${k.skeleton ? "kpi-skeleton" : ""}`}>
              {k.icon && <div className="kpi-cell-icon">{k.icon}</div>}
              <div className="kpi-cell-label">{k.label}</div>
              <div className={`kpi-cell-value ${k.cls || ""}`}>{k.value}</div>
              <div className="kpi-cell-sub">{k.sub}</div>
            </div>
          ))}
        </div>

        {/* Page content — passes activeTab down */}
        <div className="page-content">
          <PredictionForm externalTab={tabId[activeTab]} setExternalTab={(id) => {
            const rev = Object.entries(tabId).find(([, v]) => v === id)?.[0];
            if (rev) setActiveTab(rev);
          }} onPredictionComplete={fetchStats} />
        </div>
      </div>
    </div>
  );
}
