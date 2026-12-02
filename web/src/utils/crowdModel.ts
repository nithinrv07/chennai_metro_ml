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
  slots: number;
  encoding: 'base64-uint8-low-high';
  /** base64 of uint8 [pLow, pHigh] pairs, station -> day -> slot; pModerate = 100 - pLow - pHigh */
  data: string;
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
let bytes = decode(snapshot.data);

function decode(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** [Low, Moderate, High] in percent for one station/day/slot. */
function slotProbs(row: number, day: number, slot: number): [number, number, number] {
  const k = ((row * 7 + day) * snapshot.slots + slot) * 2;
  const low = bytes[k];
  const high = bytes[k + 1];
  return [low, Math.max(0, 100 - low - high), high];
}

export function getModelSource(): ModelSource {
  return source;
}

export function getModelMetrics(): CrowdSnapshot['metrics'] {
  return snapshot.metrics;
}

export function getSnapshotTime(): string | null {
  return snapshot.generatedAt;
}

/**
 * Switch to the live model API when it is reachable. The predictions are only
 * downloaded again when the server's model is newer than the copy bundled with
 * the app (`trainedAt` comes from /api/ml/health). Returns true when live.
 */
export async function refreshFromApi(trainedAt: string | null | undefined, timeoutMs = 4000): Promise<boolean> {
  if (!trainedAt) return false;
  if (trainedAt === snapshot.generatedAt) {
    source = 'live';
    return true;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch('/api/ml/snapshot', { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = (await res.json()) as CrowdSnapshot;
    if (typeof data?.data !== 'string' || !Array.isArray(data?.stations) || !data.slots) return false;
    snapshot = data;
    stationRow = new Map(snapshot.stations.map((id, i) => [id, i]));
    bytes = decode(snapshot.data);
    source = 'live';
    return true;
  } catch {
    return false;
  }
}

/** Predicted platform crowd at a station for a day (0 = Monday) and minute of day. */
export function forecast(stationId: string, dayIndex: number, minute: number): StationForecast {
  const row = stationRow.get(stationId);
  if (row === undefined || !STATION_BY_ID.has(stationId)) {
    return { probabilities: { Low: 1, Moderate: 0, High: 0 }, level: 'Low', confidence: 0, loadPct: 0 };
  }
  const day = ((dayIndex % 7) + 7) % 7;
  const n = snapshot.slots;
  const pos = (minute / 60 - snapshot.slotStart) / snapshot.slotStep;
  const i = Math.max(0, Math.min(n - 1, Math.floor(pos)));
  const j = Math.min(n - 1, i + 1);
  const w = Math.max(0, Math.min(1, pos - i));
  const a = slotProbs(row, day, i);
  const b = slotProbs(row, day, j);
  const p = [0, 1, 2].map(k => ((1 - w) * a[k] + w * b[k]) / 100);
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
