import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Flag, MapPin, Search, TrainFront, Clock, CreditCard, Repeat, Layers, DoorOpen } from 'lucide-react';
import { RouteStop } from '../types';
import { ALL_METRO_STATIONS, stopById } from '../data/transitData';
import { LINES, LineId, INTERCHANGES, resolveStation, stationShort, formatClock, fareBetween, STATION_BY_ID } from '../utils/network';
import { lineStyle } from '../utils/lineStyle';
import { TripPlan, departureBoard, routeStations } from '../utils/journeyEngine';
import { forecast } from '../utils/crowdModel';
import { useClock } from '../clock';
import { crowdDotClass } from './HomeDashboard';
import { LineStatusChart } from './LineStatusChart';
import { Language } from '../types';

interface MetroNetworkMapProps {
  currentStop: RouteStop;
  destination: string;
  plan: TripPlan;
  language?: Language;
  onSelectStation: (station: RouteStop) => void;
  onSelectDestination: (dest: string) => void;
  onOpenGuide?: (stationId: string) => void;
}

// ---------------------------------------------------------------------------
// Schematic layout. Blue Line runs top (Wimco Nagar) to bottom (Airport) on the
// right; Green Line loops west from Central to Alandur. The Yellow Line leaves
// Vadapalani westwards and runs down the left edge to Poonamallee (its non-stop
// run past unopened stations is dashed). Labels sit on the outer side of each
// line with fixed spacing so they never overlap, on any screen.
// ---------------------------------------------------------------------------
// Spacing keeps every station's touch area at least ~24 CSS px on a 360 px phone.
const W = 470;
const BLUE_X = 300;
const GREEN_X = 168;
const STEP = 32;
const STEP_CORE = 46; // Central to Alandur: room for the 14 Green Line stations alongside
const TOP = 24;
const FONT = 13;
const YELLOW_X = 34;

type Pt = { x: number; y: number; side: 'left' | 'right' };

/** Corner points drawn between two stations whose segment is not a straight line. */
const ELBOWS = new Map<string, { x: number; y: number }[]>();
const elbowKey = (a: string, b: string) => `${a}|${b}`;

function buildLayout(): { pos: Map<string, Pt>; height: number; greenPath: string; bluePath: string; yellowPath: string; yellowGapPath: string } {
  const pos = new Map<string, Pt>();
  const iCentral = LINES.blue.indexOf('stop-central');
  const iAlandurBlue = LINES.blue.indexOf('stop-alandur');
  let y = TOP;
  LINES.blue.forEach((id, i) => {
    if (i > 0) y += i > iCentral && i <= iAlandurBlue ? STEP_CORE : STEP;
    pos.set(id, { x: BLUE_X, y, side: 'right' });
  });
  const central = pos.get('stop-central')!;
  const alandur = pos.get('stop-alandur')!;
  const green = LINES.green;
  const iAlandur = green.indexOf('stop-alandur');
  const inner = green.slice(1, iAlandur); // stations between Central and Alandur
  const y0 = central.y + 40;
  const y1 = alandur.y - 40;
  inner.forEach((id, k) => pos.set(id, { x: GREEN_X, y: y0 + ((y1 - y0) * k) / (inner.length - 1), side: 'left' }));
  // Beyond Alandur (St. Thomas Mount), below-left of Alandur
  green.slice(iAlandur + 1).forEach((id, k) => pos.set(id, { x: BLUE_X - 80, y: alandur.y + 40 + k * STEP, side: 'left' }));

  // Yellow Line: Vadapalani -> (non-stop) -> Porur Junction ... Poonamallee Bypass, drawn from the
  // top of the left edge downwards, below the Green Line labels.
  const yellow = [...LINES.yellow].reverse(); // Vadapalani first
  const vada = pos.get('stop-vadapalani')!;
  const lowestLeftLabel = Math.max(...green.slice(1).map(id => pos.get(id)!.y));
  let yy = lowestLeftLabel + 40;
  yellow.slice(1).forEach((id, k) => { if (k > 0) yy += STEP; pos.set(id, { x: YELLOW_X, y: yy, side: 'right' }); });
  const first = pos.get(yellow[1])!;
  const corner1 = { x: vada.x - 22, y: vada.y };
  const corner2 = { x: YELLOW_X, y: vada.y + 22 };
  const gapPts = [vada, corner1, corner2, first];
  ELBOWS.set(elbowKey('stop-vadapalani', yellow[1]), [corner1, corner2]);
  ELBOWS.set(elbowKey(yellow[1], 'stop-vadapalani'), [corner2, corner1]);
  const yellowGapPath = gapPts.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
  const yellowPath = yellow.slice(1).map((id, i) => `${i ? 'L' : 'M'}${pos.get(id)!.x},${pos.get(id)!.y}`).join(' ');

  const bluePath = LINES.blue.map((id, i) => `${i ? 'L' : 'M'}${pos.get(id)!.x},${pos.get(id)!.y}`).join(' ');
  const greenPath = green.map((id, i) => `${i ? 'L' : 'M'}${pos.get(id)!.x},${pos.get(id)!.y}`).join(' ');
  const height = Math.max(...[...pos.values()].map(p => p.y)) + TOP;
  return { pos, height, greenPath, bluePath, yellowPath, yellowGapPath };
}

const LAYOUT = buildLayout();

/** Shorter labels for the few names too long for a phone-width map. */
const MAP_LABEL: Record<string, string> = {
  'stop-sir-theagaraya': 'Theagaraya College',
  'stop-pachaiyappas': "Pachaiyappa's",
  'stop-tiruvottriyur-theradi': 'Tiruvottriyur Ther.',
  'stop-poonamallee-gh': 'Poonamallee Govt Hosp.',
};

/** Station-to-station points including any corner, for drawing a route segment. */
function segmentPoints(a: string, b: string) {
  return [LAYOUT.pos.get(a)!, ...(ELBOWS.get(elbowKey(a, b)) ?? []), LAYOUT.pos.get(b)!];
}

function segmentLine(a: string, b: string): LineId {
  for (const line of ['green', 'blue', 'yellow'] as const) {
    const seq = LINES[line];
    const i = seq.indexOf(a);
    const j = seq.indexOf(b);
    if (i >= 0 && j >= 0 && Math.abs(i - j) === 1) return line;
  }
  return 'blue';
}

export const MetroNetworkMap: React.FC<MetroNetworkMapProps> = ({ currentStop, destination, plan, language = 'en', onSelectStation, onSelectDestination, onOpenGuide }) => {
  const clock = useClock();
  const [showCrowd, setShowCrowd] = useState(true);
  const [selectedId, setSelectedId] = useState<string>(currentStop.id);
  const [query, setQuery] = useState('');
  const dest = resolveStation(destination);

  // The highlighted route is the one the planner actually recommends, so the
  // stops and fare here always match the Plan and My Trip tabs.
  const best = plan.status === 'ok' ? plan.trains.find(t => t.id === plan.options[0]?.train.id) ?? plan.trains[0] : undefined;
  const route = useMemo(() => {
    if (best) return { stationIds: best.stationIds, transferIds: best.transferIds };
    if (dest && dest.id !== currentStop.id) return routeStations(currentStop.id, dest.id);
    return { stationIds: [] as string[], transferIds: [] as string[] };
  }, [best, dest, currentStop.id]);
  const onRoute = new Set(route.stationIds);
  const fare = dest && dest.id !== currentStop.id ? fareBetween(currentStop.id, dest.id) : null;

  const routePath = route.stationIds.length ? route.stationIds.slice(1)
    .reduce((pts, id, i) => [...pts, ...segmentPoints(route.stationIds[i], id).slice(1)], [LAYOUT.pos.get(route.stationIds[0])!] as { x: number; y: number }[])
    .map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ') : '';
  const routeColorSegments = route.stationIds.slice(1).map((id, i) => ({ a: route.stationIds[i], b: id, line: segmentLine(route.stationIds[i], id) }));

  const loads = useMemo(() => new Map(ALL_METRO_STATIONS.map(s => [s.id, forecast(s.id, clock.dayIndex, clock.minute)])),
    [clock.dayIndex, clock.minute, clock.modelVersion]);

  const selected = stopById(selectedId) ?? currentStop;
  const selForecast = loads.get(selected.id)!;
  const board = useMemo(() => departureBoard(selected.id, clock.dayIndex, clock.minute, 20).slice(0, 4),
    [selected.id, clock.dayIndex, clock.minute, clock.modelVersion]);

  const matches = query.trim()
    ? ALL_METRO_STATIONS.filter(s => `${s.name} ${s.short} ${s.tamilName ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6)
    : [];

  const swap = () => {
    if (!dest) return;
    const newOrigin = stopById(dest.id);
    if (!newOrigin) return;
    onSelectDestination(currentStop.name);
    onSelectStation(newOrigin);
  };

  return (
    <div className="grid gap-6 pb-24 lg:pb-10 lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr] lg:items-start">
      {/* Route summary */}
      <section className="lg:col-start-2 card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-extrabold text-slate-600 uppercase tracking-widest">Route</span>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight truncate">
              {currentStop.short} → {dest?.short ?? '—'}
            </h1>
          </div>
          <button type="button" onClick={swap} disabled={!dest} aria-label="Swap start and destination"
            className="w-11 h-11 flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer disabled:opacity-40 shrink-0">
            <ArrowLeftRight className="w-4 h-4" />
          </button>
        </div>
        {dest && dest.id !== currentStop.id ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-bold text-slate-600 uppercase flex items-center gap-1"><MapPin className="w-3 h-3" />Stops</div>
              <div className="text-lg font-extrabold font-mono text-slate-900">{route.stationIds.length - 1}</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-bold text-slate-600 uppercase flex items-center gap-1"><CreditCard className="w-3 h-3" />Fare</div>
              <div className="text-lg font-extrabold font-mono text-slate-900">₹{fare?.token}</div>
              <div className="text-xs text-slate-600">₹{fare?.card} card/QR</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-bold text-slate-600 uppercase flex items-center gap-1"><Clock className="w-3 h-3" />Journey time</div>
              {best ? (
                <>
                  <div className="text-lg font-extrabold font-mono text-slate-900">{best.arriveMinute - best.departMinute} min</div>
                  <div className="text-xs text-slate-600">{formatClock(best.departMinute)} → {formatClock(best.arriveMinute)}</div>
                </>
              ) : <div className="text-xs text-slate-600 pt-1">{plan.status === 'closed' ? 'Metro closed' : 'No trains'}</div>}
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-bold text-slate-600 uppercase flex items-center gap-1"><Repeat className="w-3 h-3" />Change</div>
              <div className="text-sm font-extrabold text-slate-900 pt-1">{route.transferIds.length ? route.transferIds.map(stationShort).join(', ') : 'None'}</div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-600">Choose a destination different from your start station to see the route.</p>
        )}
      </section>

      {/* Map: left column on wide screens */}
      <section className="lg:col-start-1 lg:row-start-1 lg:row-span-3 card p-4 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a station" aria-label="Find a station"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 min-h-11 text-sm focus:outline-none focus:border-blue-500" />
            {matches.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                {matches.map(s => (
                  <li key={s.id}>
                    <button type="button" onClick={() => { setSelectedId(s.id); setQuery(''); }}
                      className="w-full text-left px-3 min-h-11 text-sm hover:bg-blue-50 cursor-pointer">{s.short}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" onClick={() => setShowCrowd(v => !v)} aria-pressed={showCrowd}
            className={`min-h-11 px-3 rounded-xl text-sm font-bold flex items-center gap-1.5 cursor-pointer ${showCrowd ? 'bg-[#0066B2] text-white' : 'bg-slate-100 text-slate-600'}`}>
            <Layers className="w-3.5 h-3.5" />Crowding at {clock.timeLabel}
          </button>
        </div>

        <svg viewBox={`0 0 ${W} ${LAYOUT.height}`} className="w-full max-w-lg mx-auto block" role="img" aria-label="Chennai Metro network map">
          <path d={LAYOUT.bluePath} stroke="#0066B2" strokeWidth={6} fill="none" strokeLinejoin="round" opacity={route.stationIds.length ? 0.25 : 1} />
          <path d={LAYOUT.greenPath} stroke="#059669" strokeWidth={6} fill="none" strokeLinejoin="round" opacity={route.stationIds.length ? 0.25 : 1} />
          <path d={LAYOUT.yellowPath} stroke={lineStyle('yellow').hex} strokeWidth={6} fill="none" strokeLinejoin="round" opacity={route.stationIds.length ? 0.3 : 1} />
          <path d={LAYOUT.yellowGapPath} stroke={lineStyle('yellow').hex} strokeWidth={6} fill="none" strokeLinejoin="round" strokeDasharray="10 7" opacity={route.stationIds.length ? 0.3 : 1} />
          <text x={YELLOW_X + 12} y={(LAYOUT.pos.get('stop-vadapalani')!.y + LAYOUT.pos.get('stop-porur-junction')!.y) / 2 + 12} fontSize={11} fontWeight={700} fill="#92400e">
            non-stop
          </text>
          {routeColorSegments.map((s, i) => (
            <path key={`${s.a}-${s.b}`} pathLength={1} style={{ animationDelay: `${i * 30}ms` }} d={segmentPoints(s.a, s.b).map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ')}
              stroke={lineStyle(s.line).hex} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" fill="none" className="route-draw" />
          ))}
          {routePath && <path d={routePath} stroke="white" strokeWidth={2} fill="none" strokeDasharray="2 6" strokeLinecap="round" />}

          {ALL_METRO_STATIONS.map(s => {
            const p = LAYOUT.pos.get(s.id);
            if (!p) return null;
            const isX = INTERCHANGES.includes(s.id);
            const isStart = s.id === currentStop.id;
            const isEnd = s.id === dest?.id;
            const isSel = s.id === selectedId;
            const dim = route.stationIds.length > 0 && !onRoute.has(s.id);
            const load = loads.get(s.id)!.loadPct;
            const fill = showCrowd ? (load < 40 ? '#10b981' : load < 70 ? '#f59e0b' : '#f43f5e') : 'white';
            const labelX = isX ? p.x + 16 : p.side === 'right' ? p.x + 14 : p.x - 14;
            return (
              <g key={s.id} onClick={() => setSelectedId(s.id)} className="cursor-pointer" opacity={dim ? 0.45 : 1}>
                <rect x={p.side === 'right' || isX ? p.x - 14 : p.x - 160} y={p.y - 14} width={174} height={28} fill="transparent" />
                <circle cx={p.x} cy={p.y} r={isX ? 8 : 5.5} fill={fill} stroke={isX ? '#0f172a' : lineStyle(STATION_BY_ID.get(s.id)?.lines[0]).hex} strokeWidth={isX ? 3 : 2.5} />
                {(isStart || isEnd) && <circle cx={p.x} cy={p.y} r={12} fill="none" stroke={isStart ? '#0066B2' : '#0f172a'} strokeWidth={2.5} />}
                {isSel && <circle cx={p.x} cy={p.y} r={15} fill="none" stroke="#f59e0b" strokeWidth={2} strokeDasharray="3 3" />}
                <text x={labelX} y={p.y + 4.5} textAnchor={p.side === 'right' || isX ? 'start' : 'end'} fontSize={FONT}
                  fontWeight={isX || isStart || isEnd || onRoute.has(s.id) ? 800 : 500} fill="#0f172a">
                  {MAP_LABEL[s.id] ?? s.short}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-600 justify-center">
          <span className="flex items-center gap-1"><span className="w-4 h-1.5 rounded bg-[#0066B2]" />Blue Line</span>
          <span className="flex items-center gap-1"><span className="w-4 h-1.5 rounded bg-emerald-600" />Green Line</span>
          <span className="flex items-center gap-1"><span className="w-4 h-1.5 rounded bg-[#F2B705]" />Yellow Line</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full border-[3px] border-slate-900" />Interchange</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full border-2 border-[#0066B2]" />Start</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full border-2 border-slate-900" />Destination</span>
          {showCrowd && <>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />Low</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" />Moderate</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-rose-500" />High</span>
          </>}
        </div>
      </section>

      {/* Selected station */}
      <section id="map-selected-station" className="lg:col-start-2 scroll-mt-20 card p-5 sm:p-6 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">{selected.name}</h3>
            {selected.tamilName && <div className="text-xs text-slate-600">{selected.tamilName}</div>}
            <div className="text-xs text-slate-600 mt-1 flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${crowdDotClass(selForecast.level)}`} />
              Predicted {selForecast.level.toLowerCase()} on the platform at {clock.timeLabel} (~{selForecast.loadPct}%)
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            {onOpenGuide && (
              <button type="button" onClick={() => onOpenGuide(selected.id)}
                className="min-h-11 px-3 rounded-xl border border-slate-300 text-slate-900 text-sm font-bold flex items-center gap-1 hover:bg-slate-50 cursor-pointer">
                <DoorOpen className="w-3.5 h-3.5" />{language === 'ta' ? 'வாயில்கள் & நடைமேடைகள்' : 'Gates & platforms'}
              </button>
            )}
            {selected.id !== currentStop.id && (
              <button type="button" onClick={() => onSelectStation(selected)}
                className="min-h-11 px-3 rounded-xl bg-[#0066B2] text-white text-sm font-bold flex items-center gap-1 cursor-pointer">
                <MapPin className="w-3.5 h-3.5" />Start here
              </button>
            )}
            {selected.id !== dest?.id && (
              <button type="button" onClick={() => onSelectDestination(selected.name)}
                className="min-h-11 px-3 rounded-xl bg-slate-900 text-white text-sm font-bold flex items-center gap-1 cursor-pointer">
                <Flag className="w-3.5 h-3.5" />Go here
              </button>
            )}
          </div>
        </div>
        {board.length > 0 ? (
          <ul className="divide-y divide-slate-100 text-xs">
            {board.map(t => (
              <li key={t.id} className="py-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                  <TrainFront className={`w-3.5 h-3.5 shrink-0 ${lineStyle(t.lineColor).text}`} />
                  <span className="font-mono font-bold">{t.routeNumber}</span>
                  <span className="text-slate-600 truncate">to {t.terminusName}</span>
                </span>
                <span className="font-mono font-bold shrink-0">{formatClock(t.departMinute)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-600">{plan.status === 'closed' ? 'Metro is closed at this time (service 05:00 to 23:00).' : 'No departures in the next 20 minutes.'}</p>
        )}
      </section>

      <div className="lg:col-start-2 min-w-0">
      <LineStatusChart currentStop={currentStop} language={language}
        onSelectStation={st => {
          setSelectedId(st.id);
          document.getElementById('map-selected-station')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }} />
      </div>
    </div>
  );
};
