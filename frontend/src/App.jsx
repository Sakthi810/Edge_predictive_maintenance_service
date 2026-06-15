import { useState, useEffect } from "react";
import PredictionForm from "./components/PredictionForm";
import './App.css';

const KPIS = [
  { label: "Model Accuracy",   value: "98.2%",  sub: "Classification model",  cls: "c-success" },
  { label: "F1 Score",         value: "0.967",  sub: "Weighted average" },
  { label: "Training Samples", value: "10,000", sub: "UCI AI4I 2020 dataset" },
  { label: "Avg Inference",    value: "43 ms",  sub: "Per prediction",         cls: "c-accent" },
];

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
            <span className="online-badge">
              <span className="online-dot" />
              Online
            </span>
          </div>
        </header>

        {/* KPI bar */}
        <div className="kpi-bar">
          {KPIS.map(k => (
            <div key={k.label} className="kpi-cell">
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
          }} />
        </div>
      </div>
    </div>
  );
}
