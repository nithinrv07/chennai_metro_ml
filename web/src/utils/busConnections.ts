/**
 * Buses and other transport at metro stations, from CMRL's Metro Connect (feeder minibus) and
 * Multimodal Integration pages (build_bus_connections.py). Departure times are CMRL's tentative timetables.
 */
import data from '../data/busConnections.json';

export interface FeederRoute {
  route: string;
  stationId: string;
  via: string[];
  to: string;
  buses: number | null;
  /** Minutes after midnight, leaving the metro station. null when CMRL's timetable could not be matched. */
  departures: number[] | null;
  stops: string[];
  timetableUrl: string | null;
}

export interface Connection {
  name: string;
  kind: 'bus' | 'rail' | 'airport';
  distanceM: number | null;
  how: string;
}

const RAW = data as unknown as {
  source: string; feederPage: string; multimodalPage: string; feederUpdated: string | null;
  retrieved: string; feeder: FeederRoute[]; connections: Record<string, Connection[]>;
};

export const BUS_SOURCE = { feederPage: RAW.feederPage, multimodalPage: RAW.multimodalPage, updated: RAW.feederUpdated, retrieved: RAW.retrieved };

export function feederRoutes(stationId: string): FeederRoute[] {
  return RAW.feeder.filter(r => r.stationId === stationId);
}

export function connectionsAt(stationId: string): Connection[] {
  return RAW.connections[stationId] ?? [];
}

export function hasBusInfo(stationId: string): boolean {
  return feederRoutes(stationId).length > 0 || connectionsAt(stationId).length > 0;
}

/** The next `count` timetabled departures at or after `minute` (same day only). */
export function nextDepartures(route: FeederRoute, minute: number, count = 2): number[] {
  return (route.departures ?? []).filter(d => d >= minute).slice(0, count);
}

/** First and last departure, for "every day from 5:45 to 21:30" style text. */
export function serviceSpan(route: FeederRoute): [number, number] | null {
  const d = route.departures;
  return d && d.length ? [d[0], d[d.length - 1]] : null;
}

/** Feeder buses leaving `stationId` after a train arrives at `arriveMinute`, soonest first. */
export function busesAfterArrival(stationId: string, arriveMinute: number, exitMinutes = 3): { route: FeederRoute; depart: number }[] {
  return feederRoutes(stationId)
    .map(route => ({ route, depart: nextDepartures(route, arriveMinute + exitMinutes, 1)[0] }))
    .filter((x): x is { route: FeederRoute; depart: number } => x.depart !== undefined)
    .sort((a, b) => a.depart - b.depart);
}

/** Gate landmarks that mention a bus stop or terminus (from the station layout data). */
export const BUS_WORDS = /\bbus\b|terminus/i;
