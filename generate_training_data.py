"""
Generate the synthetic training dataset for the crowd model.

IMPORTANT: CMRL does not publish per-station, per-half-hour ridership, so this
dataset is SYNTHETIC. It is generated from transparent assumptions about how
Chennai commuters travel (documented below) and is meant to exercise the full
ML pipeline end to end. Replace data/processed/training_crowd_data.csv with
real AFC gate counts when available and every downstream step keeps working.

Demand model per station and half-hour slot:
    load% = 64 * station_size * time_profile(kind, day, t) * day_noise * slot_noise
  * kind (from web/src/data/network.json):
      residential - strong morning peak (people leaving home), softer evening
      cbd         - evening peak dominates (offices emptying), small lunch bump
      hub         - rail / bus / air terminals, busy across the whole day
      leisure     - malls and beach, evening and weekend heavy
  * weekdays use two Gaussian rush-hour peaks (~08:45 and ~18:30);
    Saturdays dampen the morning rush; Sundays shift demand to the afternoon.
  * Monday mornings run ~8% heavier and Friday evenings ~10% heavier.
  * day_noise ~ N(1, 0.07) models citywide variation (weather, events);
    slot_noise ~ N(1, 0.10) models local randomness.

Crowd level: Low (< 40%), Moderate (40-70%), High (>= 70%).
"""
import json
import os
from datetime import datetime, timedelta

import numpy as np
import pandas as pd

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
NETWORK_JSON = os.path.join(BASE_DIR, "web", "src", "data", "network.json")
OUTPUT_CSV = os.path.join(BASE_DIR, "data", "processed", "training_crowd_data.csv")

START_DATE = datetime(2026, 8, 3)  # a Monday
N_DAYS = 56                        # 8 full weeks
SLOTS = [5 + 0.5 * i for i in range(36)]  # 05:00 ... 22:30
LOW_MAX, MODERATE_MAX = 40.0, 70.0


def g(t, mu, sigma):
    return np.exp(-0.5 * ((t - mu) / sigma) ** 2)


def time_profile(kind: str, day_index: int, t: float) -> float:
    """Relative demand (roughly 0.1 - 1.2) for a station kind at decimal hour t."""
    if kind == "residential":
        morning, evening, base, midday = 1.0 * g(t, 8.75, 0.9), 0.55 * g(t, 18.5, 1.3), 0.16, 0.08 * g(t, 13, 2)
    elif kind == "cbd":
        morning, evening, base, midday = 0.55 * g(t, 9.25, 0.8), 1.0 * g(t, 18.25, 1.1), 0.16, 0.2 * g(t, 13.25, 0.8)
    elif kind == "hub":
        morning, evening, base, midday = 0.8 * g(t, 9.0, 1.1), 0.85 * g(t, 18.5, 1.4), 0.28, 0.15 * g(t, 13, 2)
    else:  # leisure
        morning, evening, base, midday = 0.55 * g(t, 9.25, 0.9), 0.8 * g(t, 19.0, 1.6), 0.2, 0.2 * g(t, 13.5, 1.5)

    if day_index == 0:      # Monday morning rush is heavier
        morning *= 1.08
    elif day_index == 4:    # Friday evening rush is heavier
        evening *= 1.10
    elif day_index == 5:    # Saturday
        morning *= 0.65
        evening *= 0.85
        midday += 0.25 * g(t, 16.5, 2.5) * (2.4 if kind == "leisure" else 1.0)
    elif day_index == 6:    # Sunday / holiday
        morning *= 0.3
        evening *= 0.7
        midday += 0.3 * g(t, 16.5, 2.8) * (2.7 if kind == "leisure" else 1.0)
    return base + morning + evening + midday


def crowd_level(load: float) -> str:
    if load < LOW_MAX:
        return "Low"
    if load < MODERATE_MAX:
        return "Moderate"
    return "High"


def main():
    rng = np.random.default_rng(42)
    with open(NETWORK_JSON, encoding="utf-8") as f:
        stations = json.load(f)["stations"]

    records = []
    for d in range(N_DAYS):
        date = START_DATE + timedelta(days=d)
        day_index = date.weekday()
        day_noise = rng.normal(1.0, 0.07)
        for st in stations:
            for t in SLOTS:
                load = 64.0 * st["size"] * time_profile(st["kind"], day_index, t)
                load *= day_noise * rng.normal(1.0, 0.10)
                load = float(np.clip(load, 3, 120))
                hour, minute = int(t), int(round((t % 1) * 60))
                records.append({
                    "Timestamp": f"{date:%Y-%m-%d} {hour:02d}:{minute:02d}:00",
                    "Date": f"{date:%Y-%m-%d}",
                    "Day_Of_Week": date.strftime("%A"),
                    "Station_Id": st["id"],
                    "Station_Name": st["name"],
                    "Station_Kind": st["kind"],
                    "Platform_Load_Pct": round(load, 1),
                    "Crowd_Level": crowd_level(load),
                })

    df = pd.DataFrame(records).sort_values(["Timestamp", "Station_Id"])
    os.makedirs(os.path.dirname(OUTPUT_CSV), exist_ok=True)
    df.to_csv(OUTPUT_CSV, index=False)
    print(f"Wrote {len(df)} synthetic rows to {OUTPUT_CSV}")
    print(f"Dates {df['Date'].min()} to {df['Date'].max()}, {df['Station_Id'].nunique()} stations")
    print("Class balance:\n" + df["Crowd_Level"].value_counts(normalize=True).round(3).to_string())


if __name__ == "__main__":
    main()
