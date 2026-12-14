import React, { useEffect, useMemo, useState } from 'react';
import { X, TrainFront, CheckCircle2, Repeat } from 'lucide-react';
import { PlannedTrain } from '../utils/journeyEngine';
import { formatClock, stationShort, hopDuration } from '../utils/network';
import { lineStyle } from '../utils/lineStyle';
import { chennaiNow } from '../utils/timeManager';
import { useClock } from '../clock';

interface LiveTrackingModalProps {
  bus: PlannedTrain;
  onClose: () => void;
  onTripCompleted: () => void;
}

/** Scheduled time at every stop: each train's departure/arrival spread over its stops by run time. */
function stopTimes(t: PlannedTrain): { id: string; minute: number }[] {
  const ids = t.stationIds;
  const legs = [
    { from: t.boardStationId, depart: t.departMinute, arrive: t.laterLegs[0] ? t.laterLegs[0].depart - t.laterLegs[0].waitMinutes : t.arriveMinute },
    ...t.laterLegs.map(l => ({ from: l.fromId, depart: l.depart, arrive: l.arrive })),
  ];
  const starts = legs.map(l => ids.indexOf(l.from));
  const out: { id: string; minute: number }[] = [];
  legs.forEach((leg, k) => {
    const a = starts[k];
    const b = k + 1 < legs.length ? starts[k + 1] : ids.length - 1;
    const w = ids.slice(a, b).map((id, i) => hopDuration(id, ids[a + i + 1]));
    const total = w.reduce((x, y) => x + y, 0) || 1;
    let acc = 0;
    for (let i = a; i <= b; i++) {
      if (i > a) acc += w[i - a - 1];
      if (k > 0 && i === a) continue; // the change station is listed once, at the arrival time
      out.push({ id: ids[i], minute: leg.depart + ((leg.arrive - leg.depart) * acc) / total });
    }
  });
  return out;
}

/**
 * Trip view based on the timetable. With the live clock it follows the scheduled
 * position; the app has no GPS or train telemetry, and says so.
 */
export const LiveTrackingModal: React.FC<LiveTrackingModalProps> = ({ bus, onClose, onTripCompleted }) => {
  const clock = useClock();
  const [now, setNow] = useState(() => { const c = chennaiNow(); return c.hours * 60 + c.minutes + c.seconds / 60; });
  useEffect(() => {
    if (!clock.isLive) return;
    const timer = setInterval(() => { const c = chennaiNow(); setNow(c.hours * 60 + c.minutes + c.seconds / 60); }, 5000);
    return () => clearInterval(timer);
  }, [clock.isLive]);

  const times = useMemo(() => stopTimes(bus), [bus]);
  const current = clock.isLive ? now : null;
  const reached = current === null ? -1 : times.filter(s => s.minute <= current).length - 1;
  const status = current === null ? null
    : current < bus.departMinute ? `Train due at ${stationShort(bus.boardStationId)} in ${Math.ceil(bus.departMinute - current)} min`
    : current >= bus.arriveMinute ? 'Scheduled to have arrived'
    : `Scheduled near ${stationShort(times[Math.max(0, reached)].id)} · ${Math.ceil(bus.arriveMinute - current)} min to go`;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Trip in progress">
      <div className="bg-white border border-slate-200 w-full max-w-lg rounded-3xl p-6 shadow-2xl relative max-h-[90vh] flex flex-col">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 cursor-pointer">
          <X className="w-4 h-4" />
        </button>
        <div className="pr-10">
          <span className="text-xs font-extrabold text-slate-600 uppercase tracking-widest">Your trip</span>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <TrainFront className={`w-5 h-5 ${lineStyle(bus.lineColor).text}`} />
            {bus.routeNumber} towards {bus.terminusName}
          </h2>
          <p className="text-xs text-slate-600">
            {formatClock(bus.departMinute)} → {formatClock(bus.arriveMinute)} · {bus.arriveMinute - bus.departMinute} min · ₹{bus.tokenFare}
          </p>
          <p className="text-xs font-bold text-[#0066B2] mt-2 min-h-[1rem]">
            {status ?? 'You are planning ahead, so this shows the timetable only.'}
          </p>
        </div>

        <ol className="mt-4 overflow-y-auto flex-1 pr-1">
          {times.map((s, i) => {
            const done = i <= reached;
            const changeIdx = bus.transferIds.indexOf(s.id);
            const isTransfer = changeIdx >= 0;
            const nextLeg = isTransfer ? bus.laterLegs[changeIdx] : undefined;
            const isEnd = i === 0 || i === times.length - 1;
            return (
              <li key={s.id} className="flex items-stretch gap-3">
                <div className="flex flex-col items-center w-4">
                  <span className={`w-0.5 flex-1 ${i === 0 ? 'bg-transparent' : done ? 'bg-[#0066B2]' : 'bg-slate-200'}`} />
                  <span className={`rounded-full shrink-0 ${isEnd || isTransfer ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'} ${done ? 'bg-[#0066B2]' : 'bg-white border-2 border-slate-300'}`} />
                  <span className={`w-0.5 flex-1 ${i === times.length - 1 ? 'bg-transparent' : i < reached ? 'bg-[#0066B2]' : 'bg-slate-200'}`} />
                </div>
                <div className="flex-1 py-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className={`${isEnd || isTransfer ? 'font-extrabold text-slate-900' : 'text-slate-600'}`}>
                    {stationShort(s.id)}
                    {nextLeg && <span className="ml-1 text-xs font-bold text-amber-700 inline-flex items-center gap-0.5"><Repeat className="w-3 h-3" />change to {nextLeg.runNumber}</span>}
                  </span>
                  <span className="font-mono text-slate-600">{formatClock(Math.round(s.minute))}</span>
                </div>
              </li>
            );
          })}
        </ol>

        <p className="text-xs text-slate-600 mt-3">Times between stops are estimated from the timetable. Live train positions are not available to this app.</p>
        <button type="button" onClick={onTripCompleted}
          className="mt-3 w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer">
          <CheckCircle2 className="w-4 h-4" />I've arrived — rate the crowd
        </button>
      </div>
    </div>
  );
};
