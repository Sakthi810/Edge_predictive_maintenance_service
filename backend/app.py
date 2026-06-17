import uuid
import contextlib
import joblib
import pandas as pd
from typing import List, Optional
from fastapi import FastAPI, HTTPException, Request, Query
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
from pydantic import BaseModel, Field

import database as db

BASE_DIR   = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "models" / "global_model.pkl"


# ── Lifespan ─────────────────────────────────────────────────────────────────
@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    # Load ML model
    try:
        if not MODEL_PATH.exists():
            print(f"CRITICAL: Model file not found at {MODEL_PATH}")
            app.state.model = None
        else:
            app.state.model = joblib.load(MODEL_PATH)
            print("Model loaded successfully.")
    except Exception as e:
        print(f"CRITICAL: Failed to load model: {e}")
        app.state.model = None

    # Connect to MySQL
    ok = db.init_db()
    if ok:
        print("MySQL ready — predictions will be stored.")
    else:
        print("WARNING: MySQL unavailable — predictions will NOT be stored.")

    yield

    app.state.model = None
    db.close_db()


# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="Edge Predictive Maintenance API",
    description="Real-time equipment failure prediction with MySQL persistence.",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Schemas ───────────────────────────────────────────────────────────────────
class MachineData(BaseModel):
    air_temperature:     float = Field(..., ge=200.0, le=400.0)
    process_temperature: float = Field(..., ge=200.0, le=400.0)
    rotational_speed:    int   = Field(..., ge=0, le=10000)
    torque:              float = Field(..., ge=0.0, le=500.0)
    tool_wear:           int   = Field(..., ge=0, le=1000)
    twf: int = Field(default=0, ge=0, le=1)
    hdf: int = Field(default=0, ge=0, le=1)
    pwf: int = Field(default=0, ge=0, le=1)
    osf: int = Field(default=0, ge=0, le=1)
    rnf: int = Field(default=0, ge=0, le=1)


# ── Core inference ────────────────────────────────────────────────────────────
def _infer(model, data: MachineData) -> dict:
    df = pd.DataFrame([{
        "Air temperature [K]":      data.air_temperature,
        "Process temperature [K]":  data.process_temperature,
        "Rotational speed [rpm]":   data.rotational_speed,
        "Torque [Nm]":              data.torque,
        "Tool wear [min]":          data.tool_wear,
        "TWF": data.twf, "HDF": data.hdf,
        "PWF": data.pwf, "OSF": data.osf, "RNF": data.rnf,
    }])

    prediction       = int(model.predict(df)[0])
    probability      = float(model.predict_proba(df)[0][1])
    failure_prob     = round(probability * 100, 2)

    if failure_prob < 30:
        risk_level     = "Low"
        recommendation = "Machine operating normally. Continue scheduled monitoring."
    elif failure_prob < 70:
        risk_level     = "Medium"
        recommendation = "Schedule preventive maintenance within 48 hours."
    else:
        risk_level     = "High"
        recommendation = "Immediate maintenance required. Take machine offline."

    if prediction == 1:
        status = "Machine Failure Expected"
    elif failure_prob >= 30:
        status = "Warning: Maintenance Recommended"
    else:
        status = "Normal Operation"

    return {
        "prediction":          prediction,
        "status":              status,
        "failure_probability": failure_prob,
        "risk_level":          risk_level,
        "recommendation":      recommendation,
    }


def _require_model(request: Request):
    if not getattr(request.app.state, "model", None):
        raise HTTPException(503, detail="ML model is not loaded.")
    return request.app.state.model


# ── Routes ────────────────────────────────────────────────────────────────────

@app.get("/")
def home():
    return {"message": "Edge Predictive Maintenance API v2.0"}


@app.get("/health")
def health(request: Request):
    model_ok = getattr(request.app.state, "model", None) is not None
    if not model_ok:
        raise HTTPException(503, detail="Model not loaded.")
    return {"status": "healthy", "model_loaded": True}


# ── Single prediction ─────────────────────────────────────────────────────────
@app.post("/predict")
def predict(data: MachineData, request: Request, mode: str = "single"):
    model  = _require_model(request)
    try:
        result = _infer(model, data)
        # Persist to MySQL (fire-and-forget; failure doesn't break the API)
        row_id = db.save_prediction(data, result, mode=mode)
        return {**result, "db_id": row_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, detail=str(e))


# ── Batch prediction ──────────────────────────────────────────────────────────
@app.post("/predict/batch")
def predict_batch(data_list: List[MachineData], request: Request):
    model = _require_model(request)
    if not data_list:
        raise HTTPException(400, detail="Input list cannot be empty.")

    try:
        batch_id = str(uuid.uuid4())  # group all rows in this batch
        records  = [{
            "Air temperature [K]":     d.air_temperature,
            "Process temperature [K]": d.process_temperature,
            "Rotational speed [rpm]":  d.rotational_speed,
            "Torque [Nm]":             d.torque,
            "Tool wear [min]":         d.tool_wear,
            "TWF": d.twf, "HDF": d.hdf,
            "PWF": d.pwf, "OSF": d.osf, "RNF": d.rnf,
        } for d in data_list]

        df          = pd.DataFrame(records)
        predictions = model.predict(df)
        probas      = model.predict_proba(df)

        results = []
        for i, d in enumerate(data_list):
            pred      = int(predictions[i])
            fail_prob = round(float(probas[i][1]) * 100, 2)

            if fail_prob < 30:
                risk, rec = "Low",    "Machine operating normally. Continue scheduled monitoring."
            elif fail_prob < 70:
                risk, rec = "Medium", "Schedule preventive maintenance within 48 hours."
            else:
                risk, rec = "High",   "Immediate maintenance required. Take machine offline."

            if pred == 1:
                status_str = "Machine Failure Expected"
            elif fail_prob >= 30:
                status_str = "Warning: Maintenance Recommended"
            else:
                status_str = "Normal Operation"

            row_result = {
                "prediction":          pred,
                "status":              status_str,
                "failure_probability": fail_prob,
                "risk_level":          risk,
                "recommendation":      rec,
            }

            # Save each row to MySQL
            db.save_prediction(d, row_result, mode="batch", batch_id=batch_id)

            results.append({
                "index":      i,
                "batch_id":   batch_id,
                **row_result,
                "input": {
                    "air_temperature":     d.air_temperature,
                    "process_temperature": d.process_temperature,
                    "rotational_speed":    d.rotational_speed,
                    "torque":              d.torque,
                    "tool_wear":           d.tool_wear,
                },
            })

        total    = len(results)
        failures = sum(1 for r in results if r["prediction"] == 1)
        warnings = sum(1 for r in results if r["prediction"] == 0 and r["failure_probability"] >= 30)

        return {
            "batch_id": batch_id,
            "predictions": results,
            "summary": {
                "total_records":    total,
                "failures_detected": failures,
                "warnings_detected": warnings,
                "normal_records":   total - failures - warnings,
            },
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, detail=f"Batch prediction failed: {e}")


# ── History endpoints ─────────────────────────────────────────────────────────
@app.get("/history")
def history(
    limit:  int            = Query(50,   ge=1, le=200),
    offset: int            = Query(0,    ge=0),
    risk:   Optional[str]  = Query(None, description="Filter: Low | Medium | High"),
):
    """Return paginated prediction history from MySQL."""
    rows = db.get_history(limit=limit, offset=offset, risk_filter=risk)
    return {"count": len(rows), "rows": rows}


# @app.get("/history/stats")
# def history_stats():
#     """Aggregate statistics across all stored predictions."""
#     stats = db.get_stats()
#     return stats
