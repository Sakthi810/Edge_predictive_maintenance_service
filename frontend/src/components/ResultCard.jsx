/* Compute sensor risk contribution scores (0–100) */
function getFactors(sensors) {
  if (!sensors) return [];
  return [
    {
      label: "Tool Wear",
      pct: Math.min(100, Math.round((sensors.tool_wear / 250) * 100)),
      value: `${sensors.tool_wear} min`,
    },
    {
      label: "Torque",
      pct: Math.min(100, Math.round((Math.abs(sensors.torque - 40) / 55) * 100)),
      value: `${sensors.torque} Nm`,
    },
    {
      label: "Speed Dev.",
      pct: Math.min(100, Math.round((Math.abs(sensors.rotational_speed - 1500) / 1500) * 100)),
      value: `${sensors.rotational_speed} rpm`,
    },
    {
      label: "Thermal Δ",
      pct: Math.min(100, Math.round(((sensors.process_temperature - sensors.air_temperature) / 20) * 100)),
      value: `${Math.round((sensors.process_temperature - sensors.air_temperature) * 10) / 10} K`,
    },
  ].sort((a, b) => b.pct - a.pct);
}

export default function ResultCard({ result, sensors, activeFlags = [], inline = false }) {
  /* ── Empty state ─────────────────────────────── */
  if (!result) {
    return (
      <div className="result-panel">
        <div className="result-panel-header">
          <span className="result-panel-title">Prediction Result</span>
        </div>
        <div className="result-empty">
          <div className="result-empty-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
            </svg>
          </div>
          <p>Configure sensor parameters and click</p>
          <p><strong style={{ color: "var(--text)" }}>Run Prediction</strong> to view the assessment.</p>
        </div>
      </div>
    );
  }

  const risk      = result.risk_level?.toLowerCase() || "low";
  const isFailing = result.prediction === 1;

  /* Color tokens per risk level */
  const colors = {
    high:   { main: "#ef4444", bg: "rgba(239,68,68,0.08)",   border: "rgba(239,68,68,0.22)",   track: "rgba(239,68,68,0.15)",   label: "#fca5a5" },
    medium: { main: "#f59e0b", bg: "rgba(245,158,11,0.08)",  border: "rgba(245,158,11,0.22)",  track: "rgba(245,158,11,0.15)",  label: "#fcd34d" },
    low:    { main: "#10b981", bg: "rgba(16,185,129,0.08)",  border: "rgba(16,185,129,0.22)",  track: "rgba(16,185,129,0.15)",  label: "#6ee7b7" },
  };
  const C = colors[risk] || colors.low;

  const factors = getFactors(sensors);

  /* Bar color based on factor percentage */
  const barColor = pct =>
    pct >= 70 ? "#ef4444" :
    pct >= 40 ? "#f59e0b" : "#10b981";

  const barBg = pct =>
    pct >= 70 ? "rgba(239,68,68,0.12)" :
    pct >= 40 ? "rgba(245,158,11,0.12)" : "rgba(16,185,129,0.12)";

  return (
    <div className="result-panel anim-fade-up" style={{ borderColor: C.border }}>

      {/* Header */}
      {!inline && (
        <div className="result-panel-header" style={{ borderBottomColor: C.border, background: C.bg }}>
          <span className="result-panel-title">Prediction Result</span>
          <span className={`risk-badge risk-${risk}`}>{result.risk_level} Risk</span>
        </div>
      )}

      {/* Probability block */}
      <div className="prob-block" style={{ background: C.bg, borderBottom: `1px solid ${C.border}` }}>
        {/* Risk icon ring */}
        <div className="prob-icon-ring" style={{ borderColor: C.border, background: C.track }}>
          {risk === "high" ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={C.main} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
          ) : risk === "medium" ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={C.main} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={C.main} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
              <polyline points="22 4 12 14.01 9 11.01"/>
            </svg>
          )}
        </div>

        <div className="prob-percent" style={{ color: C.main }}>
          {result.failure_probability}%
        </div>
        <div className="prob-caption" style={{ color: C.label }}>Failure Probability</div>

        {/* Progress bar */}
        <div className="prob-track" style={{ background: C.track }}>
          <div
            className="prob-fill"
            style={{
              width: `${result.failure_probability}%`,
              background: `linear-gradient(90deg, ${C.main}99, ${C.main})`,
              boxShadow: `0 0 8px ${C.main}66`,
            }}
          />
        </div>
      </div>

      {/* Status rows */}
      <div className="result-rows">
        {/* Status row */}
        <div className="result-row" style={{
          background: isFailing ? "rgba(239,68,68,0.07)" : "rgba(16,185,129,0.07)",
          borderColor: isFailing ? "rgba(239,68,68,0.2)" : "rgba(16,185,129,0.2)",
          border: "1px solid",
          borderRadius: "7px",
        }}>
          <span className="result-row-label">
            <span className="row-dot" style={{ background: isFailing ? "#ef4444" : "#10b981" }} />
            Status
          </span>
          <span className="result-row-value" style={{ color: isFailing ? "#fca5a5" : "#6ee7b7" }}>
            {isFailing ? "⚠ Failure Expected" : "✓ Normal Operation"}
          </span>
        </div>

        {/* Action row */}
        <div className="result-row" style={{
          background: C.bg,
          borderColor: C.border,
          border: "1px solid",
          borderRadius: "7px",
        }}>
          <span className="result-row-label">
            <span className="row-dot" style={{ background: C.main }} />
            Action Required
          </span>
          <span className="result-row-value" style={{ color: C.label }}>
            {risk === "high" ? "🔴 Immediate" : risk === "medium" ? "🟡 Planned" : "🟢 Routine"}
          </span>
        </div>
      </div>

      {/* Recommendation */}
      {result.recommendation && (
        <div className="reco-box" style={{ borderLeftColor: C.main, background: C.bg, borderColor: C.border }}>
          <div className="reco-label" style={{ color: C.main }}>Recommendation</div>
          <div className="reco-text">{result.recommendation}</div>
        </div>
      )}

      {/* Sensor risk contribution bars */}
      {factors.length > 0 && (
        <div className="factors-section">
          <div className="factors-title">Sensor Risk Contribution</div>
          {factors.map(f => (
            <div key={f.label} className="factor-row">
              <div className="factor-name">{f.label}</div>
              <div className="factor-track" style={{ background: barBg(f.pct) }}>
                <div
                  className="factor-fill"
                  style={{
                    width: `${f.pct}%`,
                    background: barColor(f.pct),
                    boxShadow: `0 0 6px ${barColor(f.pct)}66`,
                  }}
                />
              </div>
              <div className="factor-pct" style={{ color: barColor(f.pct) }}>{f.pct}%</div>
            </div>
          ))}
        </div>
      )}

      {/* Active failure flags */}
      {activeFlags.length > 0 && (
        <div className="active-flags">
          {activeFlags.map(f => (
            <span key={f} className="flag-chip">{f.toUpperCase()}</span>
          ))}
        </div>
      )}
    </div>
  );
}
