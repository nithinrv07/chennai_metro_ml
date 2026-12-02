import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Flag, MapPin, Search, TrainFront, Clock, CreditCard, Repeat, Layers } from 'lucide-react';
import { RouteStop } from '../types';
import { ALL_METRO_STATIONS, stopById } from '../data/transitData';
import { LINES, INTERCHANGES, resolveStation, stationShort, formatClock, fareBetween } from '../utils/network';
import { TripPlan, departureBoard, routeStations } from '../utils/journeyEngine';
import { forecast } from '../utils/crowdModel';
import { useClock } from '../clock';
import { crowdDotClass } from './HomeDashboard';

interface MetroNetworkMapProps {
  currentStop: RouteStop;
  destination: string;
  plan: TripPlan;
  onSelectStation: (station: RouteStop) => void;
  onSelectDestination: (dest: string) => void;
}

// ---------------------------------------------------------------------------
// Schematic layout. Blue Line runs top (Wimco Nagar) to bottom (Airport) on the
// right; Green Line loops west from Central to Alandur. Labels sit on the outer
// side of each line with fixed spacing so they never overlap, on any screen.
// ---------------------------------------------------------------------------
const W = 420;
const BLUE_X = 275;
const GREEN_X = 135;
const STEP = 28;
const TOP = 24;

type Pt = { x: number; y: number; side: 'left' | 'right' };

function buildLayout(): { pos: Map<string, Pt>; height: number; greenPath: string; bluePath: string } {
  const pos = new Map<string, Pt>();
  LINES.blue.forEach((id, i) => pos.set(id, { x: BLUE_X, y: TOP + i * STEP, side: 'right' }));
  const central = pos.get('stop-central')!;
  const alandur = pos.get('stop-alandur')!;
  const green = LINES.green;
  const iAlandur = green.indexOf('stop-alandur');
  const inner = green.slice(1, iAlandur); // stations between Central and Alandur
  const y0 = central.y + 28;
  const y1 = alandur.y - 28;
  inner.forEach((id, k) => pos.set(id, { x: GREEN_X, y: y0 + ((y1 - y0) * k) / (inner.length - 1), side: 'left' }));
  // Beyond Alandur (St. Thomas Mount), below-left of Alandur
  green.slice(iAlandur + 1).forEach((id, k) => pos.set(id, { x: BLUE_X - 70, y: alandur.y + 36 + k * STEP, side: 'left' }));

  const bluePath = LINES.blue.map((id, i) => `${i ? 'L' : 'M'}${pos.get(id)!.x},${pos.get(id)!.y}`).join(' ');
  const greenPath = green.map((id, i) => `${i ? 'L' : 'M'}${pos.get(id)!.x},${pos.get(id)!.y}`).join(' ');
  const height = Math.max(...[...pos.values()].map(p => p.y)) + TOP;
  return { pos, height, greenPath, bluePath };
}

const LAYOUT = buildLayout();

function segmentLine(a: string, b: string): 'blue' | 'green' {
  for (const line of ['green', 'blue'] as const) {
    const seq = LINES[line];
    const i = seq.indexOf(a);
    const j = seq.indexOf(b);
    if (i >= 0 && j >= 0 && Math.abs(i - j) === 1) return line;
  }
  return 'blue';
}

export const MetroNetworkMap: React.FC<MetroNetworkMapProps> = ({ currentStop, destination, plan, onSelectStation, onSelectDestination }) => {
  const clock = useClock();
  const [showCrowd, setShowCrowd] = useState(true);
  const [selectedId, setSelectedId] = useState<string>(currentStop.id);
  const [query, setQuery] = useState('');
  const dest = resolveStation(destination);

  // The highlighted route is the one the planner actually recommends, so the
  // stops and fare here always match the Plan and My Trip tabs.
  const best = plan.status === 'ok' ? plan.trains.find(t => t.id === plan.options[0]?.train.id) ?? plan.trains[0] : undefined;
  const route = useMemo(() => {
    if (best) return { stationIds: best.stationIds, transferAt: best.transferAt };
    if (dest && dest.id !== currentStop.id) return routeStations(currentStop.id, dest.id);
    return { stationIds: [] as string[], transferAt: undefined };
  }, [best, dest, currentStop.id]);
  const onRoute = new Set(route.stationIds);
  const fare = dest && dest.id !== currentStop.id ? fareBetween(currentStop.id, dest.id) : null;

  const routePath = route.stationIds.map((id, i) => `${i ? 'L' : 'M'}${LAYOUT.pos.get(id)!.x},${LAYOUT.pos.get(id)!.y}`).join(' ');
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
    <div className="space-y-6 pb-24">
      {/* Route summary */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Route</span>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight truncate">
              {currentStop.short} → {dest?.short ?? '—'}
            </h1>
          </div>
          <button type="button" onClick={swap} disabled={!dest} aria-label="Swap start and destination"
            className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer disabled:opacity-40 shrink-0">
            <ArrowLeftRight className="w-4 h-4" />
          </button>
        </div>
        {dest && dest.id !== currentStop.id ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1"><MapPin className="w-3 h-3" />Stops</div>
              <div className="text-lg font-black font-mono text-slate-900">{route.stationIds.length - 1}</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1"><CreditCard className="w-3 h-3" />Fare</div>
              <div className="text-lg font-black font-mono text-slate-900">₹{fare?.token}</div>
              <div className="text-[10px] text-slate-500">₹{fare?.card} card/QR</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1"><Clock className="w-3 h-3" />Next trip</div>
              {best ? (
                <>
                  <div className="text-lg font-black font-mono text-slate-900">{best.arriveMinute - best.departMinute} min</div>
                  <div className="text-[10px] text-slate-500">{formatClock(best.departMinute)} → {formatClock(best.arriveMinute)}</div>
                </>
              ) : <div className="text-xs text-slate-500 pt-1">{plan.status === 'closed' ? 'Metro closed' : 'No trains'}</div>}
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1"><Repeat className="w-3 h-3" />Change</div>
              <div className="text-sm font-black text-slate-900 pt-1">{route.transferAt ? stationShort(route.transferAt) : 'None'}</div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Choose a destination different from your start station to see the route.</p>
        )}
      </section>

      {/* Map */}
      <section className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a station" aria-label="Find a station"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            {matches.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                {matches.map(s => (
                  <li key={s.id}>
                    <button type="button" onClick={() => { setSelectedId(s.id); setQuery(''); }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 cursor-pointer">{s.short}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" onClick={() => setShowCrowd(v => !v)} aria-pressed={showCrowd}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${showCrowd ? 'bg-[#0066B2] text-white' : 'bg-slate-100 text-slate-600'}`}>
            <Layers className="w-3.5 h-3.5" />Crowding at {clock.timeLabel}
          </button>
        </div>

        <svg viewBox={`0 0 ${W} ${LAYOUT.height}`} className="w-full max-w-md mx-auto block" role="img" aria-label="Chennai Metro network map">
          <path d={LAYOUT.bluePath} stroke="#0066B2" strokeWidth={6} fill="none" strokeLinejoin="round" opacity={route.stationIds.length ? 0.25 : 1} />
          <path d={LAYOUT.greenPath} stroke="#059669" strokeWidth={6} fill="none" strokeLinejoin="round" opacity={route.stationIds.length ? 0.25 : 1} />
          {routeColorSegments.map(s => {
            const a = LAYOUT.pos.get(s.a)!;
            const b = LAYOUT.pos.get(s.b)!;
            return <line key={`${s.a}-${s.b}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={s.line === 'blue' ? '#0066B2' : '#059669'} strokeWidth={8} strokeLinecap="round" />;
          })}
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
            const labelX = isX ? p.x + 14 : p.side === 'right' ? p.x + 12 : p.x - 12;
            return (
              <g key={s.id} onClick={() => setSelectedId(s.id)} className="cursor-pointer" opacity={dim ? 0.45 : 1}>
                <rect x={p.side === 'right' || isX ? p.x - 10 : p.x - 150} y={p.y - 11} width={160} height={22} fill="transparent" />
                <circle cx={p.x} cy={p.y} r={isX ? 8 : 5.5} fill={fill} stroke={isX ? '#0f172a' : p.side === 'right' ? '#0066B2' : '#059669'} strokeWidth={isX ? 3 : 2.5} />
                {(isStart || isEnd) && <circle cx={p.x} cy={p.y} r={12} fill="none" stroke={isStart ? '#0066B2' : '#0f172a'} strokeWidth={2.5} />}
                {isSel && <circle cx={p.x} cy={p.y} r={15} fill="none" stroke="#f59e0b" strokeWidth={2} strokeDasharray="3 3" />}
                <text x={labelX} y={p.y + 3.5} textAnchor={p.side === 'right' || isX ? 'start' : 'end'} fontSize={isX || isStart || isEnd ? 11 : 10}
                  fontWeight={isX || isStart || isEnd || onRoute.has(s.id) ? 800 : 500} fill="#0f172a">
                  {s.short}{isStart ? ' (start)' : isEnd ? ' (end)' : ''}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] font-semibold text-slate-500 justify-center">
          <span className="flex items-center gap-1"><span className="w-4 h-1.5 rounded bg-[#0066B2]" />Blue Line</span>
          <span className="flex items-center gap-1"><span className="w-4 h-1.5 rounded bg-emerald-600" />Green Line</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full border-[3px] border-slate-900" />Interchange</span>
          {showCrowd && <>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />Low</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" />Moderate</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-rose-500" />High</span>
          </>}
        </div>
      </section>

      {/* Selected station */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-base font-black text-slate-900">{selected.name}</h3>
            {selected.tamilName && <div className="text-xs text-slate-500">{selected.tamilName}</div>}
            <div className="text-xs text-slate-600 mt-1 flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${crowdDotClass(selForecast.level)}`} />
              Predicted {selForecast.level.toLowerCase()} on the platform at {clock.timeLabel} (~{selForecast.loadPct}%)
            </div>
          </div>
          <div className="flex gap-2">
            {selected.id !== currentStop.id && (
              <button type="button" onClick={() => onSelectStation(selected)}
                className="px-3 py-1.5 rounded-xl bg-[#0066B2] text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
                <MapPin className="w-3.5 h-3.5" />Start here
              </button>
            )}
            {selected.id !== dest?.id && (
              <button type="button" onClick={() => onSelectDestination(selected.name)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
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
                  <TrainFront className={`w-3.5 h-3.5 shrink-0 ${t.lineColor === 'green' ? 'text-emerald-600' : 'text-[#0066B2]'}`} />
                  <span className="font-mono font-bold">{t.routeNumber}</span>
                  <span className="text-slate-500 truncate">to {t.terminusName}</span>
                </span>
                <span className="font-mono font-bold shrink-0">{formatClock(t.departMinute)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">{plan.status === 'closed' ? 'Metro is closed at this time (service 05:00 to 23:00).' : 'No departures in the next 20 minutes.'}</p>
        )}
      </section>
    </div>
  );
};
