import { useState, useEffect, useRef } from "react";
import { predictMachine, predictBatch, getHistory, getHistoryStats } from "../services/api";
import ResultCard from "./ResultCard";

const DEFAULTS = {
  air_temperature: 298.0,
  process_temperature: 308.0,
  rotational_speed: 1450,
  torque: 42.0,
  tool_wear: 120,
  twf: 0, hdf: 0, pwf: 0, osf: 0, rnf: 0,
};

const SENSORS = [
  { id: "air_temperature",    label: "Air Temperature",    unit: "K",   min: 290,  max: 310,  step: 0.1 },
  { id: "process_temperature",label: "Process Temperature", unit: "K",   min: 295,  max: 320,  step: 0.1 },
  { id: "rotational_speed",   label: "Rotational Speed",   unit: "rpm", min: 1000, max: 3000, step: 1   },
  { id: "torque",             label: "Torque",             unit: "Nm",  min: 10,   max: 100,  step: 0.1 },
  { id: "tool_wear",          label: "Tool Wear",          unit: "min", min: 0,    max: 250,  step: 1, full: true },
];

const FLAGS = [
  { id: "twf", label: "TWF", desc: "Tool Wear Failure" },
  { id: "hdf", label: "HDF", desc: "Heat Dissipation" },
  { id: "pwf", label: "PWF", desc: "Power Failure" },
  { id: "osf", label: "OSF", desc: "Overstrain" },
  { id: "rnf", label: "RNF", desc: "Random Failure" },
];

const PER_PAGE = 10;

/* ── Sparkline SVG ─────────────────────────────────────────── */
function Sparkline({ history }) {
  const W = 300, H = 72;
  if (history.length < 2) {
    return <div className="sparkline-empty">Start monitoring to see probability trend…</div>;
  }
  const max = Math.max(...history, 5);
  const xStep = W / (history.length - 1);
  const pts = history.map((v, i) => `${i * xStep},${H - (v / max) * H}`).join(" ");
  const last = history[history.length - 1];
  const color = last >= 60 ? "var(--danger)" : last >= 30 ? "var(--warning)" : "var(--success)";
  const areaPoints = `0,${H} ${pts} ${(history.length - 1) * xStep},${H}`;

  return (
    <div className="sparkline-body">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ overflow: "visible", display: "block" }}>
        <defs>
          <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%"   stopColor={color} stopOpacity="0.25" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill="url(#sg)" />
        <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle
          cx={(history.length - 1) * xStep}
          cy={H - (last / max) * H}
          r="3.5" fill={color}
        />
      </svg>
    </div>
  );
}

/* ── Main component ─────────────────────────────────────────── */
export default function PredictionForm({ externalTab, setExternalTab, onPredictionComplete }) {
  const [tab, setTab] = useState(externalTab || "single");

  useEffect(() => {
    if (externalTab && externalTab !== tab) setTab(externalTab);
  }, [externalTab]);

  const changeTab = (id) => {
    setTab(id);
    setExternalTab?.(id);
  };

  // History
  const [histRows, setHistRows]     = useState([]);
  const [histStats, setHistStats]   = useState(null);
  const [histLoading, setHistLoading] = useState(false);
  const [histFilter, setHistFilter] = useState(null); // null | 'High' | 'Medium' | 'Low'
  const [histPage, setHistPage]     = useState(1);
  const HIST_PER_PAGE = 20;

  // Single prediction
  const [form, setForm]       = useState(DEFAULTS);
  const [result, setResult]   = useState(null);
  const [sensors, setSensors] = useState(null); // snapshot at prediction time
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");

  // Batch
  const [batchResult, setBatchResult] = useState(null);
  const [batchPage, setBatchPage]     = useState(1);

  // Live monitor
  const [simRunning, setSimRunning]   = useState(false);
  const [simData, setSimData]         = useState(DEFAULTS);
  const [simResult, setSimResult]     = useState(null);
  const [probHistory, setProbHistory] = useState([]);
  const [logs, setLogs]               = useState([]);
  const simRef   = useRef(null);
  const logContainerRef = useRef(null);

  useEffect(() => {
    setError("");
    if (tab !== "sim" && simRunning) stopSim();
    if (tab === "history") loadHistory();
  }, [tab]);

  useEffect(() => {
    if (tab === "history") loadHistory();
  }, [histFilter, histPage]);

  const loadHistory = async () => {
    setHistLoading(true);
    try {
      const [hRes, sRes] = await Promise.all([
        getHistory({ limit: HIST_PER_PAGE, offset: (histPage - 1) * HIST_PER_PAGE, risk: histFilter }),
        getHistoryStats(),
      ]);
      setHistRows(hRes.data.rows || []);
      setHistStats(sRes.data);
    } catch {
      setHistRows([]); setHistStats(null);
    } finally {
      setHistLoading(false);
    }
  };

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  /* Helpers */
  const parse = (name, val) =>
    ["rotational_speed", "tool_wear", "twf", "hdf", "pwf", "osf", "rnf"].includes(name)
      ? (parseInt(val, 10) || 0)
      : (parseFloat(val) || 0);

  const setField = (name, val) => {
    setForm(prev => ({ ...prev, [name]: parse(name, val) }));
    if (error) setError("");
  };

  const toggleFlag = name =>
    setForm(prev => ({ ...prev, [name]: prev[name] === 1 ? 0 : 1 }));

  /* ── Single predict ─────────────────────────── */
  const handleSubmit = async e => {
    e?.preventDefault();
    setLoading(true); setError("");
    try {
      const snap = { ...form };
      const res = await predictMachine(snap);
      setSensors(snap);
      setResult(res.data);
      onPredictionComplete?.();
    } catch (err) {
      setResult(null); setSensors(null);
      setError(err?.response?.data?.detail || "Prediction failed. Ensure the backend is running on port 8000.");
    } finally { setLoading(false); }
  };

  const reset = () => { setForm(DEFAULTS); setResult(null); setSensors(null); setError(""); };

  /* ── Batch ──────────────────────────────────── */
  const downloadTemplate = () => {
    const csv = "air_temperature,process_temperature,rotational_speed,torque,tool_wear,twf,hdf,pwf,osf,rnf\n" +
      "298.1,308.6,1551,42.8,0,0,0,0,0,0\n300.2,309.4,1310,65.8,180,0,1,0,0,0\n" +
      "302.5,311.2,1420,53.2,120,0,0,0,0,0\n295.3,306.1,2800,12.5,230,1,0,0,0,0\n";
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })),
      download: "batch_template.csv",
    });
    a.click();
  };

  const handleCSV = e => {
    const file = e.target.files[0];
    if (!file) return;
    setError("");
    const reader = new FileReader();
    reader.onload = async ev => {
      try {
        const lines = ev.target.result.split(/\r?\n/).filter(l => l.trim());
        if (lines.length < 2) throw new Error("CSV must contain a header and at least one data row.");
        const hdrs = lines[0].split(",").map(h => h.trim().toLowerCase());
        const idx = k => hdrs.findIndex(h => h.includes(k));
        const [iA, iP, iS, iT, iW] = [idx("air"), idx("process"), hdrs.includes("rotational_speed") ? hdrs.indexOf("rotational_speed") : idx("rpm") !== -1 ? idx("rpm") : idx("speed"), idx("torque"), idx("wear")];
        if ([iA, iP, iS, iT, iW].includes(-1)) throw new Error("Missing required columns. See template for format.");
        const rows = lines.slice(1).map(l => {
          const c = l.split(",").map(s => s.trim());
          return {
            air_temperature: parseFloat(c[iA]), process_temperature: parseFloat(c[iP]),
            rotational_speed: parseInt(c[iS], 10), torque: parseFloat(c[iT]), tool_wear: parseInt(c[iW], 10),
            twf: parseInt(c[hdrs.indexOf("twf")] ?? 0, 10) || 0,
            hdf: parseInt(c[hdrs.indexOf("hdf")] ?? 0, 10) || 0,
            pwf: parseInt(c[hdrs.indexOf("pwf")] ?? 0, 10) || 0,
            osf: parseInt(c[hdrs.indexOf("osf")] ?? 0, 10) || 0,
            rnf: parseInt(c[hdrs.indexOf("rnf")] ?? 0, 10) || 0,
          };
        }).filter(r => !isNaN(r.air_temperature));
        setLoading(true);
        const res = await predictBatch(rows);
        setBatchResult(res.data); setBatchPage(1);
        onPredictionComplete?.();
      } catch (err) { setError(err.message || "Failed to parse CSV."); }
      finally { setLoading(false); }
    };
    reader.readAsText(file);
  };

  const exportBatch = () => {
    if (!batchResult) return;
    let csv = "Row,Air_Temp_K,Proc_Temp_K,Speed_RPM,Torque_Nm,Wear_Min,Fail_Prob_%,Risk,Status\n";
    batchResult.predictions.forEach(r =>
      csv += `${r.index + 1},${r.input.air_temperature},${r.input.process_temperature},${r.input.rotational_speed},${r.input.torque},${r.input.tool_wear},${r.failure_probability},${r.risk_level},${r.status}\n`
    );
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })),
      download: "predictions.csv",
    });
    a.click();
  };

  /* ── Live Monitor ───────────────────────────── */
  const rand = () => Math.random() - 0.5;
  const ts   = () => new Date().toLocaleTimeString();

  const addLog = (msg, type) =>
    setLogs(prev => [...prev, { ts: ts(), msg, type }].slice(-80));

  const startSim = () => {
    setSimRunning(true); setError("");
    setProbHistory([]);
    setLogs([{ ts: ts(), msg: "Monitoring started. Polling inference endpoint…", type: "info" }]);
    let cur = { ...form };
    setSimData(cur);

    simRef.current = setInterval(async () => {
      const air  = Math.round((298 + Math.sin(Date.now() / 8000) * 2 + rand()) * 10) / 10;
      const heat = (cur.rotational_speed * cur.torque) / 80000;
      const proc = Math.round((air + 8.5 + heat + rand()) * 10) / 10;
      let spd    = Math.min(2800, Math.max(1100, cur.rotational_speed + Math.round(rand() * 60)));
      let trq    = Math.min(90, Math.max(15, Math.round((42 * (1450 / spd) + rand() * 1.5) * 10) / 10));
      let wear   = cur.tool_wear + 1;
      if (wear > 250) wear = 0;
      const next = { ...cur, air_temperature: air, process_temperature: proc, rotational_speed: spd, torque: trq, tool_wear: wear };
      cur = next;
      setSimData(next);

      try {
        const res = (await predictMachine(next, "live")).data;
        setSimResult(res);
        setProbHistory(h => [...h, res.failure_probability].slice(-40));
        const risk = res.risk_level?.toLowerCase();
        if (res.prediction === 1) {
          addLog(`FAILURE DETECTED — ${res.risk_level} risk (${res.failure_probability}%) — ${res.recommendation}`, "fail");
        } else if (risk === "medium") {
          addLog(`Warning — ${res.risk_level} risk (${res.failure_probability}%) | Wear: ${wear}min`, "warn");
        } else {
          addLog(`Normal — ${res.risk_level} risk (${res.failure_probability}%) | Wear: ${wear}min`, "ok");
        }
        onPredictionComplete?.();
      } catch { addLog("Connection error. Retrying…", "fail"); }
    }, 1500);
  };

  const stopSim = () => {
    setSimRunning(false);
    clearInterval(simRef.current); simRef.current = null;
    addLog("Monitoring stopped.", "info");
  };

  useEffect(() => () => clearInterval(simRef.current), []);

  const activeFlags = FLAGS.map(f => f.id).filter(id => form[id] === 1);
  const thermalDelta = Math.round(Math.max(0, simData.process_temperature - simData.air_temperature) * 10) / 10;
  const loadIndex    = Math.round((simData.rotational_speed * simData.torque) / 1000);

  /* ── Gauge rating ───────────────────────────── */
  const gaugeRating = (label, val) => {
    if (label === "Tool Wear" && val >= 180) return "danger";
    if (label === "Torque"    && (val > 75 || val < 20)) return "warn";
    return "";
  };

  return (
    <main>

      {/* ══════════════════════════════════════════
          SINGLE PREDICTION
      ══════════════════════════════════════════ */}
      {tab === "single" && (
        <div className="content-grid">
          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <div className="card-title-icon">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                </div>
                Sensor Parameters
              </div>
            </div>
            <div className="card-body">
              <form onSubmit={handleSubmit}>
                <div className="sensor-grid">
                  {SENSORS.map(s => (
                    <div key={s.id} className={`sensor-row${s.full ? " full" : ""}`}>
                      <div className="sensor-label">
                        <span className="sensor-name">{s.label}</span>
                        <span className="sensor-unit-tag">{s.unit}</span>
                      </div>
                      <div className="sensor-controls">
                        <input type="range" className="slider" min={s.min} max={s.max} step={s.step}
                          value={form[s.id]} onChange={e => setField(s.id, e.target.value)} />
                        <input id={s.id} type="number" className="num-input" min={s.min} max={s.max} step={s.step}
                          value={form[s.id]} onChange={e => setField(s.id, e.target.value)} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flags-label">Failure Mode Flags</div>
                <div className="flags-row">
                  {FLAGS.map(f => (
                    <button key={f.id} type="button"
                      className={`flag-btn ${form[f.id] === 1 ? "on" : ""}`}
                      onClick={() => toggleFlag(f.id)} title={f.desc}>
                      <span className="flag-dot" /> {f.label}
                    </button>
                  ))}
                </div>

                {error && (
                  <div className="error-bar">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ flexShrink: 0, marginTop: 1 }}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                    {error}
                  </div>
                )}

                <div className="form-footer">
                  <button type="submit" className="btn-primary" disabled={loading}>
                    {loading ? <><div className="spinner" /> Predicting…</> : "Run Prediction"}
                  </button>
                  <button type="button" className="btn-ghost" onClick={reset} disabled={loading}>
                    Reset
                  </button>
                </div>
              </form>
            </div>
          </div>

          <ResultCard result={result} sensors={sensors} activeFlags={activeFlags} />
        </div>
      )}

      {/* ══════════════════════════════════════════
          BATCH ANALYSIS
      ══════════════════════════════════════════ */}
      {tab === "batch" && (
        <div className="batch-layout">
          {!batchResult && (
            <>
              <label htmlFor="csv-input" className="upload-zone">
                <input id="csv-input" type="file" accept=".csv" onChange={handleCSV}
                  style={{ display: "none" }} disabled={loading} />
                <div className="upload-zone-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                </div>
                <p>{loading ? "Processing batch…" : "Click to upload CSV file"}</p>
                <span>Required columns: air_temperature, process_temperature, rotational_speed, torque, tool_wear</span>
              </label>
              <div className="batch-helper-row">
                <p>Don't have a file?</p>
                <button type="button" className="btn-link" onClick={downloadTemplate}>
                  Download sample template →
                </button>
              </div>
            </>
          )}

          {error && (
            <div className="error-bar">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ flexShrink: 0, marginTop: 1 }}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              {error}
            </div>
          )}

          {batchResult && (() => {
            const s = batchResult.summary;
            const totalPages = Math.ceil(s.total_records / PER_PAGE);
            return (
              <>
                <div className="summary-grid">
                  <div className="summary-cell"><div className="s-val">{s.total_records}</div><div className="s-label">Total Records</div></div>
                  <div className="summary-cell c-red"><div className="s-val red">{s.failures_detected}</div><div className="s-label">Failures Detected</div></div>
                  <div className="summary-cell c-amber"><div className="s-val amber">{s.warnings_detected}</div><div className="s-label">Warnings</div></div>
                  <div className="summary-cell c-green"><div className="s-val green">{s.normal_records}</div><div className="s-label">Normal</div></div>
                </div>

                <div className="batch-actions">
                  <button type="button" className="btn-ghost"
                    onClick={() => { setBatchResult(null); setError(""); }}>
                    ← Upload new file
                  </button>
                  <button type="button" className="btn-primary"
                    style={{ flex: "none", padding: "9px 18px" }} onClick={exportBatch}>
                    Export CSV
                  </button>
                </div>

                <div className="table-card">
                  <div className="tbl-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>#</th><th>Air Temp (K)</th><th>Proc Temp (K)</th>
                          <th>Speed (rpm)</th><th>Torque (Nm)</th><th>Wear (min)</th>
                          <th>Fail Prob</th><th>Risk</th><th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {batchResult.predictions
                          .slice((batchPage - 1) * PER_PAGE, batchPage * PER_PAGE)
                          .map(row => {
                            const r = row.risk_level?.toLowerCase();
                            const c = r === "high" ? "var(--danger)" : r === "medium" ? "var(--warning)" : "var(--success)";
                            return (
                              <tr key={row.index}>
                                <td style={{ color: "var(--text-sub)" }}>{row.index + 1}</td>
                                <td>{row.input.air_temperature}</td>
                                <td>{row.input.process_temperature}</td>
                                <td>{row.input.rotational_speed}</td>
                                <td>{row.input.torque}</td>
                                <td>{row.input.tool_wear}</td>
                                <td style={{ fontWeight: 600 }}>{row.failure_probability}%</td>
                                <td style={{ color: c, fontWeight: 600 }}>{row.risk_level}</td>
                                <td style={{ color: row.prediction === 1 ? "var(--danger)" : "var(--success)", fontWeight: 500 }}>{row.status}</td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                  <div className="pagination-bar">
                    <span>
                      Rows {(batchPage - 1) * PER_PAGE + 1}–{Math.min(batchPage * PER_PAGE, s.total_records)} of {s.total_records}
                    </span>
                    <div className="page-btns">
                      <button className="page-btn" onClick={() => setBatchPage(p => p - 1)} disabled={batchPage === 1}>Prev</button>
                      <button className="page-btn" onClick={() => setBatchPage(p => p + 1)} disabled={batchPage >= totalPages}>Next</button>
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* ══════════════════════════════════════════
          LIVE MONITOR
      ══════════════════════════════════════════ */}
      {tab === "sim" && (
        <div className="monitor-layout">
          {/* Status bar */}
          <div className="monitor-bar">
            <div className="monitor-status">
              <span className={`mon-dot ${simRunning ? "live" : ""}`} />
              <span className={`mon-label ${simRunning ? "live" : ""}`}>
                {simRunning ? "Live monitoring active" : "Monitoring paused"}
              </span>
              {simRunning && simResult && (
                <span style={{ fontSize: "0.78rem", color: "var(--text-sub)", marginLeft: 8 }}>
                  — current risk: <strong style={{ color: simResult.risk_level?.toLowerCase() === "high" ? "var(--danger)" : simResult.risk_level?.toLowerCase() === "medium" ? "var(--warning)" : "var(--success)" }}>{simResult.risk_level}</strong>
                </span>
              )}
            </div>
            <button
              type="button"
              className={simRunning ? "btn-ghost" : "btn-primary"}
              style={{ padding: "8px 20px" }}
              onClick={simRunning ? stopSim : startSim}
            >
              {simRunning ? "Stop" : "Start Monitoring"}
            </button>
          </div>

          <div className="monitor-grid">
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* Sensor gauges */}
              <div className="gauge-grid">
                {[
                  { label: "Air Temp",  val: simData.air_temperature,    unit: "K",   min: 290,  max: 310 },
                  { label: "Proc Temp", val: simData.process_temperature, unit: "K",   min: 295,  max: 320 },
                  { label: "Speed",     val: simData.rotational_speed,    unit: "rpm", min: 1000, max: 3000 },
                  { label: "Torque",    val: simData.torque,              unit: "Nm",  min: 10,   max: 100 },
                  { label: "Tool Wear", val: simData.tool_wear,           unit: "min", min: 0,    max: 250 },
                ].map(g => {
                  const pct = Math.min(100, Math.max(0, ((g.val - g.min) / (g.max - g.min)) * 100));
                  const cls = gaugeRating(g.label, g.val);
                  return (
                    <div key={g.label} className={`gauge-cell ${cls}`}>
                      <div className="gauge-name">{g.label}</div>
                      <div>
                        <span className="gauge-val">{g.val}</span>
                        <span className="gauge-unit">{g.unit}</span>
                      </div>
                      <div className="gauge-bar-bg">
                        <div className={`gauge-bar-fill ${cls}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Quick stats */}
              <div className="mon-stats">
                <div className="mon-stat">
                  <div className="mon-stat-label">Temperature Delta</div>
                  <div className="mon-stat-val">{thermalDelta} K</div>
                </div>
                <div className="mon-stat">
                  <div className="mon-stat-label">Load Index</div>
                  <div className="mon-stat-val">{loadIndex}</div>
                </div>
              </div>

              {/* Probability sparkline */}
              <div className="sparkline-card">
                <div className="sparkline-header">
                  <span className="sparkline-title">Failure Probability — Last 40 readings</span>
                  {probHistory.length > 0 && (
                    <span className="sparkline-live-val" style={{
                      color: probHistory[probHistory.length - 1] >= 60 ? "var(--danger)"
                           : probHistory[probHistory.length - 1] >= 30 ? "var(--warning)" : "var(--success)"
                    }}>
                      {probHistory[probHistory.length - 1]}%
                    </span>
                  )}
                </div>
                <Sparkline history={probHistory} />
              </div>

              {/* Event log */}
              <div className="event-log">
                <div className="event-log-header">
                  <span className="event-log-title">Event Log</span>
                  <button className="log-clear" onClick={() => setLogs([])}>Clear</button>
                </div>
                <div ref={logContainerRef} className="event-log-body">
                  {logs.map((l, i) => (
                    <div key={i} className="log-entry">
                      <span className="log-ts">{l.ts}</span>
                      <span className={`log-msg ${l.type}`}>{l.msg}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Live result panel */}
            <div className="live-result-panel">
              <div className="live-result-header">
                <span>Live Prediction</span>
                {simResult && (
                  <span className={`risk-badge risk-${simResult.risk_level?.toLowerCase()}`}>
                    {simResult.risk_level} Risk
                  </span>
                )}
              </div>
              {!simResult
                ? <div className="live-idle">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--text-dim)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: "block", margin: "0 auto 10px" }}>
                      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
                    </svg>
                    Start monitoring to see live predictions.
                  </div>
                : <ResultCard result={simResult} sensors={simData} activeFlags={FLAGS.map(f => f.id).filter(id => simData[id] === 1)} inline />
              }
            </div>
          </div>
        </div>
      )}
      {/* ══════════════════════════════════════════
          HISTORY
      ══════════════════════════════════════════ */}
      {tab === "history" && (() => {
        const totalPages = histStats ? Math.ceil((histStats.total || 0) / HIST_PER_PAGE) : 1;
        return (
          <div className="history-layout">
            {/* Aggregate stats */}
            {histStats && (
              <div className="hist-stats">
                <div className="hist-stat"><span className="hist-stat-label">Total Stored</span><span className="hist-stat-val">{histStats.total ?? 0}</span></div>
                <div className="hist-stat"><span className="hist-stat-label">Failures</span><span className="hist-stat-val red">{histStats.failures ?? 0}</span></div>
                <div className="hist-stat"><span className="hist-stat-label">Warnings</span><span className="hist-stat-val amber">{histStats.warnings ?? 0}</span></div>
                <div className="hist-stat"><span className="hist-stat-label">Normal</span><span className="hist-stat-val green">{histStats.normal ?? 0}</span></div>
                <div className="hist-stat"><span className="hist-stat-label">Avg Probability</span><span className="hist-stat-val blue">{histStats.avg_probability ?? 0}%</span></div>
              </div>
            )}

            {/* Filter bar */}
            <div className="hist-bar">
              <div className="hist-filters">
                {[
                  { label: "All",    val: null },
                  { label: "High",   val: "High",   cls: "f-red" },
                  { label: "Medium", val: "Medium", cls: "f-amber" },
                  { label: "Low",    val: "Low",    cls: "f-green" },
                ].map(f => (
                  <button key={f.label}
                    className={`filter-btn ${ histFilter === f.val ? (f.cls || "active") : "" }`}
                    onClick={() => { setHistFilter(f.val); setHistPage(1); }}>
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="hist-actions">
                <button className="btn-ghost" onClick={loadHistory} disabled={histLoading}>
                  {histLoading ? "Loading…" : "↻ Refresh"}
                </button>
              </div>
            </div>

            {/* Table or empty state */}
            {histRows.length === 0 ? (
              <div className="hist-empty">
                <div className="hist-empty-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-sub)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                  </svg>
                </div>
                {histLoading
                  ? "Fetching records from MySQL…"
                  : "No predictions stored yet. Run a prediction and it will appear here."}
              </div>
            ) : (
              <div className="table-card">
                <div className="tbl-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Timestamp</th>
                        <th>Mode</th>
                        <th>Air Temp</th>
                        <th>Proc Temp</th>
                        <th>Speed</th>
                        <th>Torque</th>
                        <th>Wear</th>
                        <th>Fail Prob</th>
                        <th>Risk</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {histRows.map(row => {
                        const r   = row.risk_level?.toLowerCase();
                        const c   = r === "high" ? "var(--danger)" : r === "medium" ? "var(--warning)" : "var(--success)";
                        return (
                          <tr key={row.id}>
                            <td style={{ color: "var(--text-sub)" }}>{row.id}</td>
                            <td style={{ color: "var(--text-sub)", whiteSpace: "nowrap" }}>{row.created_at}</td>
                            <td><span className={`mode-badge ${row.mode}`}>{row.mode}</span></td>
                            <td>{row.air_temperature}</td>
                            <td>{row.process_temperature}</td>
                            <td>{row.rotational_speed}</td>
                            <td>{row.torque}</td>
                            <td>{row.tool_wear}</td>
                            <td style={{ fontWeight: 600 }}>{row.failure_probability}%</td>
                            <td style={{ color: c, fontWeight: 600 }}>{row.risk_level}</td>
                            <td style={{ color: row.prediction === 1 ? "var(--danger)" : "var(--success)", fontWeight: 500, whiteSpace: "nowrap" }}>{row.status}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="pagination-bar">
                  <span>Page {histPage} · {histStats?.total ?? histRows.length} records total</span>
                  <div className="page-btns">
                    <button className="page-btn" onClick={() => setHistPage(p => p - 1)} disabled={histPage === 1 || histLoading}>Prev</button>
                    <button className="page-btn" onClick={() => setHistPage(p => p + 1)} disabled={histPage >= totalPages || histLoading}>Next</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </main>
  );
}
