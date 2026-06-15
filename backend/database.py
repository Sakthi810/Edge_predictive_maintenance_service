"""
database.py — MySQL connection pool and helpers for Edge Predictive Maintenance
"""

import os
import logging
from datetime import datetime
import mysql.connector
from mysql.connector import pooling, Error

logger = logging.getLogger("edgepm.db")

# ── Config ────────────────────────────────────────────────────────────────────
DB_CONFIG = {
    "host":     os.getenv("DB_HOST",     "localhost"),
    "port":     int(os.getenv("DB_PORT", "3306")),
    "user":     os.getenv("DB_USER",     "root"),
    "password": os.getenv("DB_PASSWORD", "2002"),
    "database": os.getenv("DB_NAME",     "edge_predictive"),
}

# Holds the pool once initialised
_pool: pooling.MySQLConnectionPool | None = None


# ── DDL ───────────────────────────────────────────────────────────────────────
_CREATE_DB_SQL = "CREATE DATABASE IF NOT EXISTS edge_predictive CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"

_CREATE_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS predictions (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    created_at          DATETIME        DEFAULT CURRENT_TIMESTAMP,
    mode                VARCHAR(10)     NOT NULL DEFAULT 'single',
    batch_id            VARCHAR(36)     DEFAULT NULL,

    -- Sensor inputs
    air_temperature     FLOAT           NOT NULL,
    process_temperature FLOAT           NOT NULL,
    rotational_speed    INT             NOT NULL,
    torque              FLOAT           NOT NULL,
    tool_wear           INT             NOT NULL,
    twf                 TINYINT(1)      NOT NULL DEFAULT 0,
    hdf                 TINYINT(1)      NOT NULL DEFAULT 0,
    pwf                 TINYINT(1)      NOT NULL DEFAULT 0,
    osf                 TINYINT(1)      NOT NULL DEFAULT 0,
    rnf                 TINYINT(1)      NOT NULL DEFAULT 0,

    -- Model outputs
    prediction          TINYINT(1)      NOT NULL,
    failure_probability FLOAT           NOT NULL,
    risk_level          VARCHAR(10)     NOT NULL,
    recommendation      TEXT            NOT NULL,
    status              VARCHAR(100)    NOT NULL,

    INDEX idx_created_at (created_at),
    INDEX idx_mode       (mode),
    INDEX idx_batch_id   (batch_id),
    INDEX idx_risk_level (risk_level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
"""

_INSERT_SQL = """
INSERT INTO predictions (
    mode, batch_id,
    air_temperature, process_temperature, rotational_speed,
    torque, tool_wear, twf, hdf, pwf, osf, rnf,
    prediction, failure_probability, risk_level, recommendation, status
) VALUES (
    %(mode)s, %(batch_id)s,
    %(air_temperature)s, %(process_temperature)s, %(rotational_speed)s,
    %(torque)s, %(tool_wear)s, %(twf)s, %(hdf)s, %(pwf)s, %(osf)s, %(rnf)s,
    %(prediction)s, %(failure_probability)s, %(risk_level)s,
    %(recommendation)s, %(status)s
)
"""


# ── Initialisation ────────────────────────────────────────────────────────────
def init_db() -> bool:
    """
    Create database + table if they don't exist, then build the connection pool.
    Returns True on success, False if MySQL is not reachable (app still starts).
    """
    global _pool
    try:
        # Step 1 – connect without selecting a database to create it if missing
        tmp = mysql.connector.connect(
            host=DB_CONFIG["host"],
            port=DB_CONFIG["port"],
            user=DB_CONFIG["user"],
            password=DB_CONFIG["password"],
        )
        cur = tmp.cursor()
        cur.execute(_CREATE_DB_SQL)
        cur.close()
        tmp.close()

        # Step 2 – connect to the database and create the table
        tmp = mysql.connector.connect(**DB_CONFIG)
        cur = tmp.cursor()
        cur.execute(_CREATE_TABLE_SQL)
        tmp.commit()
        cur.close()
        tmp.close()

        # Step 3 – build connection pool
        _pool = pooling.MySQLConnectionPool(
            pool_name="edgepm_pool",
            pool_size=5,
            **DB_CONFIG,
        )
        logger.info("MySQL connection pool initialised — database: %s", DB_CONFIG["database"])
        return True

    except Error as exc:
        logger.warning(
            "MySQL not available — predictions will NOT be stored. Error: %s", exc
        )
        _pool = None
        return False


def close_db():
    """Close the pool on shutdown (no-op if never initialised)."""
    global _pool
    _pool = None
    logger.info("MySQL pool released.")


# ── Write helpers ─────────────────────────────────────────────────────────────
def save_prediction(input_data, result: dict, mode: str = "single", batch_id: str | None = None) -> int | None:
    """
    Persist one prediction row.
    Returns the new row id, or None if DB is unavailable.
    """
    if _pool is None:
        return None
    try:
        conn = _pool.get_connection()
        cur  = conn.cursor()
        row  = {
            "mode":                mode,
            "batch_id":            batch_id,
            "air_temperature":     input_data.air_temperature,
            "process_temperature": input_data.process_temperature,
            "rotational_speed":    input_data.rotational_speed,
            "torque":              input_data.torque,
            "tool_wear":           input_data.tool_wear,
            "twf":                 input_data.twf,
            "hdf":                 input_data.hdf,
            "pwf":                 input_data.pwf,
            "osf":                 input_data.osf,
            "rnf":                 input_data.rnf,
            "prediction":          result["prediction"],
            "failure_probability": result["failure_probability"],
            "risk_level":          result["risk_level"],
            "recommendation":      result["recommendation"],
            "status":              result["status"],
        }
        cur.execute(_INSERT_SQL, row)
        conn.commit()
        new_id = cur.lastrowid
        cur.close()
        conn.close()
        return new_id
    except Error as exc:
        logger.error("Failed to save prediction: %s", exc)
        return None


# ── Read helpers ──────────────────────────────────────────────────────────────
def get_history(limit: int = 50, offset: int = 0, risk_filter: str | None = None) -> list[dict]:
    """Return recent prediction rows, newest first."""
    if _pool is None:
        return []
    try:
        conn = _pool.get_connection()
        cur  = conn.cursor(dictionary=True)
        base  = "SELECT * FROM predictions"
        where = " WHERE risk_level = %s" if risk_filter else ""
        order = " ORDER BY created_at DESC LIMIT %s OFFSET %s"
        params = ([risk_filter, limit, offset] if risk_filter else [limit, offset])
        cur.execute(base + where + order, params)
        rows = cur.fetchall()
        for r in rows:
            if isinstance(r.get("created_at"), datetime):
                r["created_at"] = r["created_at"].strftime("%Y-%m-%d %H:%M:%S")
        cur.close()
        conn.close()
        return rows
    except Error as exc:
        logger.error("Failed to fetch history: %s", exc)
        return []


def get_stats() -> dict:
    """Aggregate stats across all stored predictions."""
    if _pool is None:
        return {}
    try:
        conn = _pool.get_connection()
        cur  = conn.cursor(dictionary=True)
        cur.execute("""
            SELECT
                COUNT(*)                                          AS total,
                SUM(prediction = 1)                               AS failures,
                SUM(prediction = 0 AND failure_probability >= 30) AS warnings,
                SUM(prediction = 0 AND failure_probability < 30)  AS normal,
                ROUND(AVG(failure_probability), 2)                AS avg_probability,
                MAX(created_at)                                   AS last_prediction
            FROM predictions
        """)
        stats = cur.fetchone() or {}
        if stats.get("last_prediction") and isinstance(stats["last_prediction"], datetime):
            stats["last_prediction"] = stats["last_prediction"].strftime("%Y-%m-%d %H:%M:%S")
        cur.close()
        conn.close()
        return {k: (int(v) if isinstance(v, int) else v) for k, v in stats.items()}
    except Error as exc:
        logger.error("Failed to fetch stats: %s", exc)
        return {}
