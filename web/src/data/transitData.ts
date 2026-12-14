import { RouteStop, UserProfile } from '../types';
import { STATIONS } from '../utils/network';

/** Starting profile for a new visitor. Stored only in this browser. */
export const INITIAL_PROFILE: UserProfile = {
  id: 'guest',
  name: 'Guest',
  email: '',
  persona: 'commuter',
  preference: 'highest_probability',
  homeStop: 'stop-guindy',
  primaryDestination: 'stop-central',
  xpPoints: 0,
  contributionsCount: 0,
  walkMinutes: 5,
  accuracyStreak: 0,
  notificationsEnabled: false,
  gpsEnabled: false,
  savedRoutes: [],
};

/** All 41 CMRL stations, generated from network.json (official station list). */
export const ALL_METRO_STATIONS: RouteStop[] = STATIONS.map(s => ({
  id: s.id,
  name: s.name,
  short: s.short,
  tamilName: s.tamil,
  lines: s.lines,
  interchange: s.lines.length > 1,
  kind: s.kind,
}));

export function stopById(id: string): RouteStop | undefined {
  return ALL_METRO_STATIONS.find(s => s.id === id);
}

/** Popular places and the metro station that serves each one. */
export const POPULAR_DESTINATIONS: { id: string; label: string; stationId: string; category: string }[] = [
  { id: 'dest-central', label: 'Chennai Central railway station', stationId: 'stop-central', category: 'Rail interchange' },
  { id: 'dest-airport', label: 'Chennai Airport', stationId: 'stop-airport', category: 'Airport' },
  { id: 'dest-egmore', label: 'Egmore railway station', stationId: 'stop-egmore', category: 'Rail interchange' },
  { id: 'dest-cmbt', label: 'CMBT bus terminus', stationId: 'stop-cmbt', category: 'Bus terminus' },
  { id: 'dest-koyambedu', label: 'Koyambedu market', stationId: 'stop-koyambedu', category: 'Market' },
  { id: 'dest-annasalai', label: 'Anna Salai / Express Avenue', stationId: 'stop-thousand-lights', category: 'Shopping' },
  { id: 'dest-marina', label: 'Marina Beach (walk from Government Estate)', stationId: 'stop-govt-estate', category: 'Leisure' },
  { id: 'dest-highcourt', label: 'High Court / Parrys Corner', stationId: 'stop-high-court', category: 'Commercial' },
  { id: 'dest-guindy', label: 'Guindy (IIT, Anna University, suburban rail)', stationId: 'stop-guindy', category: 'Education / rail' },
  { id: 'dest-vadapalani', label: 'Vadapalani (Forum mall, temple)', stationId: 'stop-vadapalani', category: 'Leisure' },
  { id: 'dest-annanagar', label: 'Anna Nagar Tower / 2nd Avenue', stationId: 'stop-annanagar', category: 'Shopping' },
  { id: 'dest-olympia', label: 'Ekkattuthangal (Olympia Tech Park)', stationId: 'stop-ekkattuthangal', category: 'IT offices' },
  { id: 'dest-stm', label: 'St. Thomas Mount suburban rail', stationId: 'stop-st-thomas-mount', category: 'Rail interchange' },
  { id: 'dest-wimco', label: 'Wimco Nagar (north terminal)', stationId: 'stop-wimco-nagar-depot', category: 'Terminal' },
  { id: 'dest-porur', label: 'Porur junction', stationId: 'stop-porur-junction', category: 'Commercial' },
  { id: 'dest-poonamallee', label: 'Poonamallee bus stand', stationId: 'stop-poonamallee-bus-stand', category: 'Bus terminus' },
];
