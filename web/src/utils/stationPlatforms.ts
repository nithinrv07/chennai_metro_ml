/**
 * Platform numbers and directions from CMRL's official station pages (build_station_layouts.py).
 * Small enough to ship with the Plan screen.
 */
import data from '../data/stationPlatforms.json';
import { LINES } from './network';

export interface Platform {
  number: number;
  towards: string;
  line: 'blue' | 'green' | 'yellow';
}

const RAW = data as unknown as { source: string; retrieved: string; stations: Record<string, [number, string, Platform['line']][]> };

export const LAYOUT_SOURCE = RAW.source;
export const LAYOUT_RETRIEVED = RAW.retrieved;

export function stationPlatforms(stationId: string): Platform[] {
  return (RAW.stations[stationId] ?? []).map(([number, towards, line]) => ({ number, towards, line }));
}

/** CMRL writes directions as free text ("St.Thomas Mount Metro & Chennai Airport"); map each part to a terminus. */
const TERMINUS_PATTERNS: [RegExp, string][] = [
  [/airport/i, 'stop-airport'],
  [/wimco/i, 'stop-wimco-nagar-depot'],
  [/thomas/i, 'stop-st-thomas-mount'],
  [/central|ramachandran/i, 'stop-central'],
  [/poonamallee/i, 'stop-poonamallee-bypass'],
  // Yellow Line platforms are signed for Light House; trains turn back at Vadapalani for now
  [/light ?house|vadapalani/i, 'stop-vadapalani'],
];

export function platformTermini(towards: string): string[] {
  return towards.split(/&|\band\b/i).flatMap(part => {
    const hit = TERMINUS_PATTERNS.find(([re]) => re.test(part));
    return hit ? [hit[1]] : [];
  });
}

/** Short, readable direction ("Airport / St. Thomas Mount") instead of CMRL's long text. */
export function platformLabel(towards: string): string {
  const names: Record<string, string> = {
    'stop-airport': 'Airport',
    'stop-wimco-nagar-depot': 'Wimco Nagar Depot',
    'stop-st-thomas-mount': 'St. Thomas Mount',
    'stop-central': 'Central',
    'stop-poonamallee-bypass': 'Poonamallee Bypass',
    'stop-vadapalani': 'Vadapalani',
  };
  const ids = [...new Set(platformTermini(towards))];
  return ids.length ? ids.map(id => names[id]).join(' / ') : towards;
}

/**
 * Platforms at `stationId` for a train whose next stop is `nextStopId`.
 * The two stations give the line and the direction; a platform matches when it is on that line
 * and one of its termini lies in the same direction along the line.
 */
export function platformsFor(stationId: string, nextStopId: string | undefined, runLine?: Platform['line']): Platform[] {
  const platforms = stationPlatforms(stationId);
  if (!platforms.length || !nextStopId) return [];
  const lines = Object.entries(LINES) as [Platform['line'], string[]][];
  // The train's own line wins when it has platforms here: Green Line trains running on to the
  // Airport leave Alandur from the Green platform even though the next stop is on the Blue Line.
  let entry = runLine && platforms.some(p => p.line === runLine) ? lines.find(([l]) => l === runLine) : undefined;
  if (!entry) {
    entry = lines.find(([, ids]) => {
      const i = ids.indexOf(stationId), j = ids.indexOf(nextStopId);
      return i >= 0 && j >= 0 && Math.abs(i - j) === 1;
    });
  }
  if (!entry) return [];
  const [line, ids] = entry;
  const here = ids.indexOf(stationId);
  // Leaving the line (Green Line train continuing to the Airport) always means heading south.
  const dir = ids.includes(nextStopId) ? Math.sign(ids.indexOf(nextStopId) - here) : 1;
  const onLine = platforms.filter(p => p.line === line);
  if (onLine.length === 1) return onLine;
  return onLine.filter(p => platformTermini(p.towards).some(t => {
    // Both lines are listed north to south. A terminus beyond this line (Green Line trains
    // running on to the Airport, Blue Line platforms signed for St. Thomas Mount) is south.
    const k = ids.includes(t) ? ids.indexOf(t) : ids.length - 1;
    return k !== here && Math.sign(k - here) === dir;
  }));
}

/** "Platform 1" or "Platform 1 or 2" (both lines' wording), or null when unknown. */
export function platformText(platforms: Platform[], lang: 'en' | 'ta' = 'en'): string | null {
  if (!platforms.length) return null;
  const nums = platforms.map(p => p.number).join(lang === 'ta' ? ' அல்லது ' : ' or ');
  return lang === 'ta' ? `நடைமேடை ${nums}` : `Platform ${nums}`;
}
