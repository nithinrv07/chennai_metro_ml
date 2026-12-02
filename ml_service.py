"""
Chennai Metro crowd-prediction API (FastAPI).

Run:  python ml_service.py      (serves on http://127.0.0.1:8000)

Endpoints
  GET  /api/ml/health      model status and held-out evaluation metrics
  POST /api/ml/predict     crowd level for one station at a given day + time
  GET  /api/ml/snapshot    predictions for every station x day x 30-min slot
                           (the web app loads this once and looks values up)
  GET  /api/ml/crowd-dna   one station's predicted crowd curve for a day
  POST /api/ml/feedback    store a commuter's trip report (used at next retrain)
  POST /api/ml/retrain     retrain on synthetic data + stored feedback, hot-reload

Train schedules, routes and fares are computed in the web app from
web/src/data/network.json (official CMRL timetable and fare chart); this
service is only responsible for the machine-learning part.
"""
import os
import threading
from datetime import datetime
from typing import Optional
from zoneinfo import ZoneInfo

import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

import crowd_model as cm

IST = ZoneInfo("Asia/Kolkata")

app = FastAPI(
    title="Chennai Metro Crowd Prediction API",
    description="Calibrated Random Forest crowd forecasts for CMRL stations",
    version="2.0.0",
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

_lock = threading.Lock()
state = {"model": None, "metrics": {}, "snapshot": None}


def _load():
    model, metrics = cm.load()
    if model is None:
        print("No saved model found - training a new one (about 20 s)...")
        model, metrics = cm.train(verbose=True)
        cm.save(model, metrics)
    state.update(model=model, metrics=metrics, snapshot=None)
    print(f"Crowd model loaded ({metrics.get('model_type')}, held-out accuracy {metrics.get('accuracy_score')})")


_load()


def _day_index(day: Optional[str], fallback: int) -> int:
    if day is None:
        return fallback
    for i, name in enumerate(cm.DAYS):
        if day.strip().lower() in (name.lower(), name[:3].lower()):
            return i
    raise HTTPException(status_code=400, detail=f"Unknown day_of_week '{day}'. Use Monday ... Sunday.")


def _station(query: str) -> str:
    sid = cm.resolve_station(query)
    if not sid:
        raise HTTPException(status_code=400, detail=f"Unknown station '{query}'. Use a CMRL station name or id.")
    return sid


def _in_service(minutes: int) -> bool:
    hours = cm.NETWORK["serviceHours"]
    return hours["open"] <= minutes < hours["close"]


def _is_peak(day_index: int, minutes: int) -> bool:
    return any(a <= minutes < b for a, b in cm.NETWORK["peakWindows"][cm.day_type(day_index)])


def _level(probs) -> str:
    return cm.CLASSES[int(max(range(3), key=lambda i: probs[i]))]


class PredictRequest(BaseModel):
    station_name: str
    hour: Optional[int] = Field(None, ge=0, le=23, description="Defaults to the current time in Chennai")
    minute: int = Field(0, ge=0, le=59)
    day_of_week: Optional[str] = Field(None, description="Monday ... Sunday; defaults to today in Chennai")


class FeedbackRequest(BaseModel):
    tripId: Optional[str] = None
    trainId: Optional[str] = None
    station_name: str
    predictedProbability: Optional[float] = None
    actualCrowd: str = Field(..., description="Low, Moderate, High or Very High")
    boardingSucceeded: bool = True
    userWaitMinutes: Optional[int] = None
    seatSecured: bool = False
    comment: Optional[str] = None
    tripLocalTime: Optional[str] = Field(None, description="Local (Chennai) date-time of the trip, ISO format")


@app.get("/api/ml/health")
def health():
    m = state["metrics"]
    feedback = len(cm._feedback_rows())
    return {
        "status": "ok",
        "model_loaded": state["model"] is not None,
        "model_type": m.get("model_type"),
        "dataset": m.get("dataset"),
        "trained_at": m.get("trained_at"),
        "accuracy_score": m.get("accuracy_score"),
        "macro_f1_score": m.get("macro_f1_score"),
        "log_loss": m.get("log_loss"),
        "baseline_accuracy": m.get("baseline_accuracy"),
        "baseline_macro_f1": m.get("baseline_macro_f1"),
        "peak_rule_accuracy": m.get("peak_rule_accuracy"),
        "peak_rule_macro_f1": m.get("peak_rule_macro_f1"),
        "validation_strategy": m.get("validation_type"),
        "train_window": m.get("train_window"),
        "test_window": m.get("test_window"),
        "probability_calibrated": True,
        "classes": cm.CLASSES,
        "total_training_samples": m.get("total_training_samples"),
        "total_testing_samples": m.get("total_testing_samples"),
        "feedback_logs_recorded": feedback,
        "feedback_samples_used": m.get("feedback_samples_used", 0),
        "supported_stations_count": len(cm.STATIONS),
        "timestamp": datetime.now(IST).isoformat(timespec="seconds"),
    }


@app.post("/api/ml/predict")
def predict(req: PredictRequest):
    sid = _station(req.station_name)
    now = datetime.now(IST)
    day = _day_index(req.day_of_week, now.weekday())
    hour = now.hour if req.hour is None else req.hour
    minute = now.minute if req.hour is None else req.minute
    minutes = hour * 60 + minute
    base = {"station_id": sid, "station_name": cm.STATIONS[sid]["name"], "day_of_week": cm.DAYS[day],
            "hour": hour, "minute": minute, "is_peak_hour": _is_peak(day, minutes)}
    if not _in_service(minutes):
        return {**base, "service_status": "Closed",
                "message": "Chennai Metro runs from 05:00 to 23:00. No crowd forecast outside service hours."}
    probs = cm.predict_proba(state["model"], [sid], [hour + minute / 60], [day])[0]
    return {
        **base,
        "service_status": "Open",
        "crowd_level": _level(probs),
        "probabilities": {c: round(float(p), 4) for c, p in zip(cm.CLASSES, probs)},
        "confidence_pct": round(float(max(probs)) * 100, 1),
        "expected_platform_load_pct": round(cm.expected_load(probs, state["metrics"]), 1),
    }


@app.get("/api/ml/snapshot")
def snapshot():
    with _lock:
        if state["snapshot"] is None:
            state["snapshot"] = cm.build_snapshot(state["model"], state["metrics"])
        return state["snapshot"]


@app.get("/api/ml/crowd-dna")
def crowd_dna(station_name: str = Query(...), day_name: Optional[str] = Query(None)):
    sid = _station(station_name)
    day = _day_index(day_name, datetime.now(IST).weekday())
    slots = cm.SNAPSHOT_SLOTS
    P = cm.predict_proba(state["model"], [sid] * len(slots), slots, [day] * len(slots))
    points = [{
        "time": f"{int(t):02d}:{int(round(t % 1 * 60)):02d}",
        "crowd_level": _level(p),
        "expected_platform_load_pct": round(cm.expected_load(p, state["metrics"]), 1),
        "probabilities": {c: round(float(x), 3) for c, x in zip(cm.CLASSES, p)},
        "is_peak_hour": _is_peak(day, int(t * 60)),
    } for t, p in zip(slots, P)]
    quietest = min(points, key=lambda x: x["expected_platform_load_pct"])
    busiest = max(points, key=lambda x: x["expected_platform_load_pct"])
    return {"station_id": sid, "station_name": cm.STATIONS[sid]["name"], "day_of_week": cm.DAYS[day],
            "quietest_slot": quietest["time"], "busiest_slot": busiest["time"], "points": points}


@app.post("/api/ml/feedback")
def feedback(req: FeedbackRequest):
    sid = _station(req.station_name)
    if req.actualCrowd not in ("Low", "Moderate", "High", "Very High", "Overflowing"):
        raise HTTPException(status_code=400, detail="actualCrowd must be Low, Moderate, High or Very High")
    now = datetime.now(IST)
    if req.tripLocalTime:
        try:
            datetime.strptime(req.tripLocalTime, "%Y-%m-%dT%H:%M:%S")
        except ValueError:
            raise HTTPException(status_code=400, detail="tripLocalTime must look like 2026-12-02T09:30:00")
    record = {
        "Trip_ID": req.tripId or f"trip-{int(now.timestamp() * 1000)}",
        "Bus_Route": req.trainId or "",
        "Station_Name": cm.STATIONS[sid]["name"],
        "Predicted_Probability": req.predictedProbability,
        "Actual_Crowd": req.actualCrowd,
        "Boarding_Succeeded": int(req.boardingSucceeded),
        "Wait_Minutes": req.userWaitMinutes,
        "Seat_Secured": int(req.seatSecured),
        "Comment": (req.comment or "").replace(",", ";").replace("\n", " "),
        "Timestamp": now.isoformat(timespec="seconds"),
        "Trip_Local_Time": req.tripLocalTime or now.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    header = not os.path.exists(cm.FEEDBACK_CSV) or os.path.getsize(cm.FEEDBACK_CSV) == 0
    with _lock:
        pd.DataFrame([record]).to_csv(cm.FEEDBACK_CSV, mode="a", index=False, header=header)
    stored = len(cm._feedback_rows())
    return {
        "success": True,
        "feedback_id": record["Trip_ID"],
        "attributedStation": record["Station_Name"],
        "feedbackStored": stored,
        "message": "Thanks! Your report is saved and will be used the next time the model is retrained.",
    }


@app.post("/api/ml/retrain")
def retrain():
    with _lock:
        model, metrics = cm.train(verbose=False)
        cm.save(model, metrics)
        state.update(model=model, metrics=metrics, snapshot=None)
    return {"success": True, "message": "Model retrained and reloaded.", "model_metadata": metrics}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("ml_service:app", host="127.0.0.1", port=int(os.environ.get("ML_PORT", 8000)), reload=False)
