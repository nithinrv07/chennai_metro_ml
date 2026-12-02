/**
 * Crowd model predictions for the web app.
 *
 * The Random Forest model is trained in Python (train_crowd_model.py). Its
 * predictions for every station x day x 30-minute slot are:
 *   - served live by the Python API at /api/ml/snapshot (refreshed after retraining), or
 *   - bundled in src/data/crowdSnapshot.json (used when the API is not deployed).
 * Both are real model output; the UI says which one is in use.
 */
import bundled from '../data/crowdSnapshot.json';
import { STATION_BY_ID } from './network';

export type CrowdClass = 'Low' | 'Moderate' | 'High';
export type ModelSource = 'live' | 'bundled';

export interface CrowdSnapshot {
  generatedAt: string | null;
  classes: CrowdClass[];
  slotStart: number;
  slotStep: number;
  loadPctByClass: Record<CrowdClass, number>;
  metrics: Record<string, string | number | null>;
  stations: string[];
  /** probs[station][day][slot] = [Low, Moderate, High] in percent */
  probs: number[][][][];
}

export interface StationForecast {
  probabilities: { Low: number; Moderate: number; High: number };
  level: CrowdClass;
  /** Probability of the predicted level, 0-100. */
  confidence: number;
  /** Expected platform load in percent (probability-weighted class means). */
  loadPct: number;
}

let snapshot: CrowdSnapshot = bundled as unknown as CrowdSnapshot;
let source: ModelSource = 'bundled';
let stationRow = new Map(snapshot.stations.map((id, i) => [id, i]));

export function getModelSource(): ModelSource {
  return source;
}

export function getModelMetrics(): CrowdSnapshot['metrics'] {
  return snapshot.metrics;
}

export function getSnapshotTime(): string | null {
  return snapshot.generatedAt;
}

/** Try to load fresh predictions from the Python API. Returns true when the live model is in use. */
export async function refreshFromApi(timeoutMs = 4000): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch('/api/ml/snapshot', { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = (await res.json()) as CrowdSnapshot;
    if (!Array.isArray(data?.probs) || !Array.isArray(data?.stations)) return false;
    snapshot = data;
    stationRow = new Map(snapshot.stations.map((id, i) => [id, i]));
    source = 'live';
    return true;
  } catch {
    return false;
  }
}

/** Predicted platform crowd at a station for a day (0 = Monday) and minute of day. */
export function forecast(stationId: string, dayIndex: number, minute: number): StationForecast {
  const row = stationRow.get(stationId);
  const days = row === undefined ? undefined : snapshot.probs[row];
  const slots = days?.[((dayIndex % 7) + 7) % 7];
  if (!slots || !STATION_BY_ID.has(stationId)) {
    return { probabilities: { Low: 1, Moderate: 0, High: 0 }, level: 'Low', confidence: 0, loadPct: 0 };
  }
  const pos = (minute / 60 - snapshot.slotStart) / snapshot.slotStep;
  const i = Math.max(0, Math.min(slots.length - 1, Math.floor(pos)));
  const j = Math.min(slots.length - 1, i + 1);
  const w = Math.max(0, Math.min(1, pos - i));
  const p = [0, 1, 2].map(k => ((1 - w) * slots[i][k] + w * slots[j][k]) / 100);
  const total = p[0] + p[1] + p[2] || 1;
  const [low, moderate, high] = p.map(x => x / total);
  const classes: CrowdClass[] = ['Low', 'Moderate', 'High'];
  const best = [low, moderate, high].indexOf(Math.max(low, moderate, high));
  const means = snapshot.loadPctByClass;
  return {
    probabilities: { Low: low, Moderate: moderate, High: high },
    level: classes[best],
    confidence: Math.round(Math.max(low, moderate, high) * 100),
    loadPct: Math.round(low * means.Low + moderate * means.Moderate + high * means.High),
  };
}

/** Whole-day curve for one station, every 30 minutes from 05:00. */
export function dayCurve(stationId: string, dayIndex: number): { minute: number; forecast: StationForecast }[] {
  const out: { minute: number; forecast: StationForecast }[] = [];
  for (let m = 5 * 60; m <= 22 * 60 + 30; m += 30) out.push({ minute: m, forecast: forecast(stationId, dayIndex, m) });
  return out;
}
