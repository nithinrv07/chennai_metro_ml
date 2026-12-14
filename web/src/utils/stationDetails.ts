/**
 * Entrance gates (and what each leads to) and lifts/escalators from CMRL's official station
 * pages (build_station_layouts.py). Only imported by lazily loaded views.
 */
import data from '../data/stationLayouts.json';

export type AccessFeature = 'wheelchair' | 'lift' | 'escalator' | 'stairs' | 'parking';

export interface Gate {
  gate: string;
  landmarks: string[];
  access: Partial<Record<AccessFeature, boolean>>;
}

export interface LiftOrEscalator {
  name: string;
  levels: string;
  location: string;
}

export interface StationDetails {
  gates: Gate[];
  liftsAndEscalators: LiftOrEscalator[];
  sources: string[];
}

const DATA = data as { source: string; retrieved: string; stations: Record<string, StationDetails> };

export function getStationDetails(stationId: string): StationDetails | null {
  return DATA.stations[stationId] ?? null;
}

export function hasDetails(g: Gate): boolean {
  return g.landmarks.length > 0 || Object.keys(g.access).length > 0;
}

export function isStepFree(g: Gate): boolean {
  return Boolean(g.access.lift || g.access.wheelchair);
}

/** Gates whose listed landmarks match the query (case-insensitive, every word must appear). */
export function gatesFor(stationId: string, query: string): Gate[] {
  const details = getStationDetails(stationId);
  if (!details) return [];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return details.gates;
  return details.gates.filter(g => g.landmarks.some(l => words.every(w => l.toLowerCase().includes(w))));
}
