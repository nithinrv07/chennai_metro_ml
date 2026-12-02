"""
Shared crowd-model code used by train_crowd_model.py (CLI) and ml_service.py (API).

The model predicts the platform crowd level (Low / Moderate / High) of a station
for a given day of week and time of day. It deliberately does NOT take an
"is peak hour" flag: peaks must be learned from the time of day itself.
"""
import base64
import json
import math
import os
from datetime import datetime
from typing import Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report, f1_score, log_loss
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
NETWORK_JSON = os.path.join(BASE_DIR, "web", "src", "data", "network.json")
TRAINING_CSV = os.path.join(BASE_DIR, "data", "processed", "training_crowd_data.csv")
FEEDBACK_CSV = os.path.join(BASE_DIR, "data", "processed", "user_feedback.csv")
MODEL_PATH = os.path.join(BASE_DIR, "models", "crowd_predictor.pkl")
METADATA_PATH = os.path.join(BASE_DIR, "models", "model_metadata.json")
SNAPSHOT_JSON = os.path.join(BASE_DIR, "web", "src", "data", "crowdSnapshot.json")

CLASSES = ["Low", "Moderate", "High"]
DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
SNAPSHOT_SLOTS = [5 + 0.5 * i for i in range(36)]  # 05:00 ... 22:30, every 30 min
FEATURES = ["Station_Id", "Station_Kind", "Station_Size", "Time_Decimal", "Time_Sin", "Time_Cos",
            "Day_Index", "Is_Weekend"]

with open(NETWORK_JSON, encoding="utf-8") as _f:
    NETWORK = json.load(_f)
STATIONS = {s["id"]: s for s in NETWORK["stations"]}


# ---------------------------------------------------------------------------
# Station name resolution
# ---------------------------------------------------------------------------
def _norm(text: str) -> str:
    text = text.lower().replace("'", "").replace(".", " ").replace("-", " ")
    for word in (" metro station", " interchange station", " station", " metro", " terminal"):
        text = text.replace(word, " ")
    return " ".join(text.split())


_ALIASES = {
    "chennai central": "stop-central", "mgr central": "stop-central", "central": "stop-central",
    "airport": "stop-airport", "maa": "stop-airport", "egmore": "stop-egmore",
    "marina": "stop-govt-estate", "anna salai": "stop-thousand-lights", "parrys": "stop-high-court",
    "tidel park": "stop-guindy", "iit madras": "stop-guindy", "anna university": "stop-guindy",
    "anna nagar": "stop-annanagar", "koyambedu cmbt": "stop-koyambedu", "cmbt": "stop-cmbt",
    "washermenpet": "stop-washermanpet", "new washermenpet": "stop-new-washermanpet",
    "thiruvotriyur": "stop-tiruvottriyur", "thiruvotriyur theradi": "stop-tiruvottriyur-theradi",
    "agdms": "stop-ag-dms", "kilpauk": "stop-kilpauk", "pachaiyappas": "stop-pachaiyappas",
    "st thomas mount": "stop-st-thomas-mount",
}


def resolve_station(query: Optional[str]) -> Optional[str]:
    """Return a station id for an id, full name, short name or common alias; else None."""
    if not query:
        return None
    query = query.strip()
    if query in STATIONS:
        return query
    q = _norm(query)
    for sid, st in STATIONS.items():
        if q in (_norm(st["name"]), _norm(st["short"])):
            return sid
    if q in _ALIASES:
        return _ALIASES[q]
    return None


# ---------------------------------------------------------------------------
# Features
# ---------------------------------------------------------------------------
def build_features(station_ids, time_decimals, day_indices) -> pd.DataFrame:
    station_ids = list(station_ids)
    t = np.asarray(time_decimals, dtype=float)
    d = np.asarray(day_indices, dtype=int)
    return pd.DataFrame({
        "Station_Id": station_ids,
        "Station_Kind": [STATIONS[s]["kind"] for s in station_ids],
        "Station_Size": [STATIONS[s]["size"] for s in station_ids],
        "Time_Decimal": t,
        "Time_Sin": np.sin(2 * np.pi * t / 24),
        "Time_Cos": np.cos(2 * np.pi * t / 24),
        "Day_Index": d,
        "Is_Weekend": (d >= 5).astype(int),
    })


def _feedback_rows() -> pd.DataFrame:
    """Turn commuter trip feedback into extra labelled rows (test entries are skipped)."""
    if not os.path.exists(FEEDBACK_CSV):
        return pd.DataFrame()
    fb = pd.read_csv(FEEDBACK_CSV)
    if fb.empty:
        return pd.DataFrame()
    level_map = {"Low": "Low", "Moderate": "Moderate", "High": "High", "Very High": "High", "Overflowing": "High"}
    rows = []
    for _, r in fb.iterrows():
        if str(r.get("Trip_ID", "")).startswith("test"):
            continue
        sid = resolve_station(str(r.get("Station_Name", "")))
        level = level_map.get(str(r.get("Actual_Crowd", "")).strip())
        try:
            ts = pd.to_datetime(r.get("Trip_Local_Time") if pd.notna(r.get("Trip_Local_Time", None)) else r.get("Timestamp"))
        except (ValueError, TypeError):
            continue
        if not sid or not level or pd.isna(ts):
            continue
        rows.append({"Timestamp": ts.strftime("%Y-%m-%d %H:%M:%S"), "Date": ts.strftime("%Y-%m-%d"),
                     "Day_Of_Week": ts.strftime("%A"), "Station_Id": sid, "Crowd_Level": level})
    return pd.DataFrame(rows)


def _prepare(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty:
        return df
    df = df.copy()
    df["Timestamp"] = pd.to_datetime(df["Timestamp"])
    return df.sort_values("Timestamp").reset_index(drop=True)


def load_training_frame() -> Tuple[pd.DataFrame, pd.DataFrame]:
    """Returns (synthetic dataset, commuter feedback rows)."""
    return _prepare(pd.read_csv(TRAINING_CSV)), _prepare(_feedback_rows())


def frame_to_xy(df: pd.DataFrame):
    t = df["Timestamp"].dt.hour + df["Timestamp"].dt.minute / 60.0
    d = df["Timestamp"].dt.weekday
    return build_features(df["Station_Id"], t, d), df["Crowd_Level"]


def make_pipeline() -> CalibratedClassifierCV:
    pre = ColumnTransformer(
        [("cat", OneHotEncoder(handle_unknown="ignore"), ["Station_Id", "Station_Kind"])],
        remainder="passthrough",
    )
    forest = RandomForestClassifier(n_estimators=60, max_depth=12, min_samples_leaf=15,
                                    class_weight="balanced_subsample", random_state=42, n_jobs=-1)
    return CalibratedClassifierCV(Pipeline([("pre", pre), ("rf", forest)]), method="sigmoid", cv=3)


# ---------------------------------------------------------------------------
# Training + evaluation
# ---------------------------------------------------------------------------
def train(verbose: bool = True) -> Tuple[CalibratedClassifierCV, Dict]:
    df, feedback = load_training_frame()
    n_feedback = len(feedback)
    dates = sorted(df["Date"].unique())
    cutoff = dates[int(len(dates) * 0.8)]
    # Feedback only ever joins the training side, so the test set stays a clean held-out period
    train_df = pd.concat([df[df["Date"] < cutoff], feedback], ignore_index=True)
    test_df = df[df["Date"] >= cutoff]
    X_train, y_train = frame_to_xy(train_df)
    X_test, y_test = frame_to_xy(test_df)

    # Baseline 1: always predict the most common class
    dummy = DummyClassifier(strategy="most_frequent").fit(X_train, y_train)
    dummy_pred = dummy.predict(X_test)

    # Baseline 2: "timetable rule" - most common level per station in vs out of official peak hours
    def is_peak(frame):
        out = []
        for t, d in zip(frame["Time_Decimal"], frame["Day_Index"]):
            windows = NETWORK["peakWindows"][day_type(int(d))]
            m = t * 60
            out.append(any(a <= m < b for a, b in windows))
        return np.array(out)

    rule_table = pd.DataFrame({"s": X_train["Station_Id"].values, "p": is_peak(X_train), "y": y_train.values}) \
        .groupby(["s", "p"])["y"].agg(lambda s: s.mode().iloc[0]).to_dict()
    rule_pred = [rule_table.get((s, p), "Low") for s, p in zip(X_test["Station_Id"], is_peak(X_test))]

    model = make_pipeline().fit(X_train, y_train)
    pred = model.predict(X_test)
    proba = model.predict_proba(X_test)
    classes = list(model.classes_)

    # Mean platform load per class -> converts class probabilities into an expected load %
    load_by_class = {c: float(df.loc[df["Crowd_Level"] == c, "Platform_Load_Pct"].mean()) for c in CLASSES}

    metrics = {
        "model_type": "CalibratedClassifierCV(RandomForestClassifier(n_estimators=60), sigmoid, cv=3)",
        "trained_at": datetime.now().isoformat(timespec="seconds"),
        "dataset": "Synthetic CMRL-pattern dataset (see generate_training_data.py) + commuter feedback",
        "features": FEATURES,
        "validation_type": "Time-aware split: train on earlier dates, test on the final 20% of dates",
        "train_window": f"{train_df['Date'].min()} to {train_df['Date'].max()}",
        "test_window": f"{test_df['Date'].min()} to {test_df['Date'].max()}",
        "total_training_samples": int(len(X_train)),
        "total_testing_samples": int(len(X_test)),
        "feedback_samples_used": int(n_feedback),
        "accuracy_score": round(float(accuracy_score(y_test, pred)), 4),
        "macro_f1_score": round(float(f1_score(y_test, pred, average="macro")), 4),
        "weighted_f1_score": round(float(f1_score(y_test, pred, average="weighted")), 4),
        "log_loss": round(float(log_loss(y_test, proba, labels=classes)), 4),
        "baseline_accuracy": round(float(accuracy_score(y_test, dummy_pred)), 4),
        "baseline_macro_f1": round(float(f1_score(y_test, dummy_pred, average="macro", zero_division=0)), 4),
        "peak_rule_accuracy": round(float(accuracy_score(y_test, rule_pred)), 4),
        "peak_rule_macro_f1": round(float(f1_score(y_test, rule_pred, average="macro", zero_division=0)), 4),
        "classes": classes,
        "load_pct_by_class": {k: round(v, 1) for k, v in load_by_class.items()},
        "supported_stations": sorted(STATIONS),
        "unique_stations_count": len(STATIONS),
    }
    if verbose:
        print(f"Train {metrics['train_window']} ({len(X_train)} rows) | Test {metrics['test_window']} ({len(X_test)} rows)")
        print(f"Model       acc {metrics['accuracy_score']:.3f}  macro-F1 {metrics['macro_f1_score']:.3f}  log-loss {metrics['log_loss']:.3f}")
        print(f"Peak rule   acc {metrics['peak_rule_accuracy']:.3f}  macro-F1 {metrics['peak_rule_macro_f1']:.3f}")
        print(f"Most-common acc {metrics['baseline_accuracy']:.3f}  macro-F1 {metrics['baseline_macro_f1']:.3f}")
        print(classification_report(y_test, pred, digits=3))

    # Refit on all data for serving
    X_all, y_all = frame_to_xy(pd.concat([df, feedback], ignore_index=True))
    model = make_pipeline().fit(X_all, y_all)
    return model, metrics


def save(model, metrics: Dict) -> None:
    os.makedirs(os.path.dirname(MODEL_PATH), exist_ok=True)
    joblib.dump(model, MODEL_PATH, compress=3)
    with open(METADATA_PATH, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)
    with open(SNAPSHOT_JSON, "w", encoding="utf-8") as f:
        json.dump(build_snapshot(model, metrics), f, separators=(",", ":"))


def load() -> Tuple[Optional[CalibratedClassifierCV], Dict]:
    if not os.path.exists(MODEL_PATH):
        return None, {}
    meta = {}
    if os.path.exists(METADATA_PATH):
        with open(METADATA_PATH, encoding="utf-8") as f:
            meta = json.load(f)
    return joblib.load(MODEL_PATH), meta


# ---------------------------------------------------------------------------
# Inference
# ---------------------------------------------------------------------------
def day_type(day_index: int) -> str:
    return "sunday" if day_index == 6 else ("saturday" if day_index == 5 else "weekday")


def predict_proba(model, station_ids: List[str], time_decimals: List[float], day_indices: List[int]) -> np.ndarray:
    """Probabilities ordered as CLASSES (Low, Moderate, High)."""
    X = build_features(station_ids, time_decimals, day_indices)
    raw = model.predict_proba(X)
    order = [list(model.classes_).index(c) for c in CLASSES]
    return raw[:, order]


def expected_load(probs, metrics: Dict) -> float:
    lbc = metrics.get("load_pct_by_class") or {"Low": 22.0, "Moderate": 53.0, "High": 85.0}
    return float(sum(p * lbc[c] for p, c in zip(probs, CLASSES)))


def build_snapshot(model, metrics: Dict) -> Dict:
    """Pre-computed predictions for every station x day x 30-min slot.

    The web app ships this file so it shows real model output even when the
    Python API is not deployed (for example on a static Vercel build).
    Layout: `data` is base64 of uint8 pairs [pLow, pHigh] (percent) ordered
    station -> day (0 = Monday) -> slot; pModerate = 100 - pLow - pHigh.
    """
    ids = [s["id"] for s in NETWORK["stations"]]
    s_col, t_col, d_col = [], [], []
    for sid in ids:
        for d in range(7):
            for t in SNAPSHOT_SLOTS:
                s_col.append(sid); t_col.append(t); d_col.append(d)
    P = predict_proba(model, s_col, t_col, d_col)
    P = np.rint(P * 100).astype(int).reshape(len(ids), 7, len(SNAPSHOT_SLOTS), 3)
    low_high = np.clip(P[..., [0, 2]], 0, 100)
    over = low_high.sum(axis=-1) > 100  # rounding can push the pair past 100
    low_high[over, 1] = 100 - low_high[over, 0]
    return {
        "generatedAt": metrics.get("trained_at"),
        "classes": CLASSES,
        "slotStart": SNAPSHOT_SLOTS[0],
        "slotStep": 0.5,
        "loadPctByClass": metrics.get("load_pct_by_class"),
        "metrics": {k: metrics.get(k) for k in ("accuracy_score", "macro_f1_score", "baseline_accuracy",
                                                 "baseline_macro_f1", "peak_rule_accuracy", "peak_rule_macro_f1",
                                                 "log_loss", "validation_type", "train_window", "test_window",
                                                 "total_training_samples", "total_testing_samples", "model_type",
                                                 "dataset", "feedback_samples_used")},
        "stations": ids,
        "slots": len(SNAPSHOT_SLOTS),
        "encoding": "base64-uint8-low-high",
        "data": base64.b64encode(low_high.astype(np.uint8).tobytes()).decode("ascii"),
    }
