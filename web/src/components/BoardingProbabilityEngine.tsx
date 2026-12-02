import React, { useEffect, useState } from 'react';
import { TrainFront, ArrowRight, Sliders, Info } from 'lucide-react';
import { PlannedTrain } from '../utils/journeyEngine';
import { formatClock, stationShort } from '../utils/network';
import { crowdDotClass } from './HomeDashboard';

interface BoardingProbabilityEngineProps {
  train: PlannedTrain;
  trains: PlannedTrain[];
  onSelectTrain: (t: PlannedTrain) => void;
  onStartTrip: (t: PlannedTrain) => void;
}

/** Same curve as estimateTrainLoad in network.ts. */
const boardingChance = (load: number) => Math.round(Math.max(30, Math.min(99, 99 / (1 + Math.exp((load - 100) / 6)))));

/**
 * Explains how a train's crowd and boarding chance were estimated, and lets the
 * commuter see how the result changes if the platform is busier or quieter than predicted.
 */
export const BoardingProbabilityEngine: React.FC<BoardingProbabilityEngineProps> = ({ train, trains, onSelectTrain, onStartTrip }) => {
  const [platform, setPlatform] = useState(train.platformLoadPct);
  useEffect(() => setPlatform(train.platformLoadPct), [train.id, train.platformLoadPct]);

  // Train-flow multiplier applied on top of the platform forecast (first leg)
  const firstLegLoad = Math.round((train.coachLoads[1] + train.coachLoads[2]) / 2 / 1.1);
  const multiplier = train.platformLoadPct > 0 ? firstLegLoad / train.platformLoadPct : 1;
  const whatIfLoad = Math.round(Math.min(100, Math.max(5, platform * multiplier)));
  const changed = platform !== train.platformLoadPct;

  return (
    <div className="space-y-5">
      <header className="pr-16">
        <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
          <TrainFront className={`w-5 h-5 ${train.lineColor === 'green' ? 'text-emerald-600' : 'text-[#0066B2]'}`} />
          {train.routeNumber} towards {train.terminusName}
        </h2>
        <p className="text-xs text-slate-500">
          Leaves {stationShort(train.boardStationId)} at {formatClock(train.departMinute)} · arrives {formatClock(train.arriveMinute)}
          {train.transferAt ? ` · change at ${stationShort(train.transferAt)}` : ''}
        </p>
      </header>

      <section className="space-y-2">
        <h3 className="text-sm font-black text-slate-900">How the estimate is built</h3>
        <ol className="space-y-2 text-xs">
          {train.factors.map((f, i) => (
            <li key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">{f.label}</div>
                <div className="text-slate-500">{f.detail}</div>
              </div>
              <span className={`font-mono font-bold shrink-0 ${i === 0 ? 'text-slate-900' : f.points < 0 ? 'text-emerald-600' : f.points > 0 ? 'text-rose-600' : 'text-slate-500'}`}>
                {i === 0 ? `${f.points}%` : `${f.points > 0 ? '+' : ''}${f.points}%`}
              </span>
            </li>
          ))}
          <li className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-3">
            <div className="font-bold text-slate-900">Estimated train load {train.transfers ? '(busiest leg)' : ''}</div>
            <span className="font-mono font-black text-[#0066B2]">{train.capacityPercentage}% → {train.boardingProbability}% boarding chance</span>
          </li>
        </ol>
        <p className="text-[11px] text-slate-500 flex gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          The platform forecast comes from the crowd model. The other adjustments are fixed, documented rules (rush direction, how many stops the train has
          already made, train frequency). Boarding chance is the chance you get on this train rather than waiting for the next; it falls steeply once load passes ~90%.
        </p>
      </section>

      <section className="p-4 rounded-2xl border border-slate-200 space-y-3">
        <h3 className="text-sm font-black text-slate-900 flex items-center gap-2"><Sliders className="w-4 h-4 text-[#0066B2]" />What if the platform is busier than predicted?</h3>
        <input type="range" min={5} max={100} value={platform} onChange={e => setPlatform(Number(e.target.value))} className="w-full accent-[#0066B2]"
          aria-label="Platform crowd percent" />
        <div className="flex items-center justify-between text-xs">
          <span>Platform crowd <strong className="font-mono">{platform}%</strong>{changed ? ` (predicted ${train.platformLoadPct}%)` : ' (as predicted)'}</span>
          <span>Train load <strong className="font-mono">~{whatIfLoad}%</strong> · boarding chance <strong className="font-mono">{boardingChance(whatIfLoad)}%</strong></span>
        </div>
        {changed && <button type="button" onClick={() => setPlatform(train.platformLoadPct)} className="text-[11px] font-bold text-[#0066B2] hover:underline cursor-pointer">Reset to prediction</button>}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-black text-slate-900">Other trains for this trip</h3>
        <div className="divide-y divide-slate-100 text-xs">
          {trains.map(t => (
            <button key={t.id} type="button" onClick={() => onSelectTrain(t)}
              className={`w-full py-2 px-2 flex items-center justify-between gap-2 text-left rounded-lg cursor-pointer ${t.id === train.id ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
              <span className="font-mono font-bold">{t.routeNumber}{t.transfers ? ' +1' : ''}</span>
              <span className="font-mono">{formatClock(t.departMinute)} → {formatClock(t.arriveMinute)}</span>
              <span className="flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${crowdDotClass(t.crowdLevel)}`} />{t.capacityPercentage}%</span>
              <span className="font-mono text-slate-500">{t.boardingProbability}% board</span>
            </button>
          ))}
        </div>
      </section>

      <button type="button" onClick={() => onStartTrip(train)}
        className="w-full py-3 rounded-2xl bg-[#0066B2] text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer">
        Start this trip <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
};
