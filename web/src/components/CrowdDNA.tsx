import React, { useMemo, useState } from 'react';
import { BarChart3, Clock, MapPin, TrendingDown, TrendingUp, Info } from 'lucide-react';
import { Language, RouteStop } from '../types';
import { DayOfWeek } from '../utils/timeManager';
import { DAY_NAMES, dayIndexOf, formatClock, isPeakTime } from '../utils/network';
import { dayCurve, getModelMetrics } from '../utils/crowdModel';
import { useClock } from '../clock';

interface CrowdDNAProps {
  currentStop: RouteStop;
  activeDayName: DayOfWeek;
  language?: Language;
  onSelectTimeSlot?: (hours: number, minutes: number, dayName: DayOfWeek) => void;
  onOpenStationModal?: () => void;
}

const barColor = (load: number) => (load < 40 ? 'bg-emerald-500' : load < 70 ? 'bg-amber-500' : 'bg-rose-500');
const cellColor = (load: number) =>
  load < 25 ? 'bg-emerald-200' : load < 40 ? 'bg-emerald-400' : load < 55 ? 'bg-amber-300' : load < 70 ? 'bg-amber-500' : load < 85 ? 'bg-rose-400' : 'bg-rose-600';

/** Lowest-average window of `width` consecutive 30-minute slots inside [from, to). */
function quietestWindow(curve: { minute: number; forecast: { loadPct: number } }[], from: number, to: number, width = 2) {
  let best: { start: number; avg: number } | null = null;
  for (let i = 0; i + width <= curve.length; i++) {
    const slots = curve.slice(i, i + width);
    if (slots[0].minute < from || slots[width - 1].minute >= to) continue;
    const avg = slots.reduce((a, s) => a + s.forecast.loadPct, 0) / width;
    if (!best || avg < best.avg) best = { start: slots[0].minute, avg };
  }
  return best;
}

export const CrowdDNA: React.FC<CrowdDNAProps> = ({ currentStop, activeDayName, language = 'en', onSelectTimeSlot, onOpenStationModal }) => {
  const isTa = language === 'ta';
  const clock = useClock();
  const [dayIdx, setDayIdx] = useState(dayIndexOf(activeDayName));
  const [hover, setHover] = useState<number | null>(null);

  const curve = useMemo(() => dayCurve(currentStop.id, dayIdx), [currentStop.id, dayIdx, clock.modelVersion]);
  const week = useMemo(() => DAY_NAMES.map((_, d) => dayCurve(currentStop.id, d)), [currentStop.id, clock.modelVersion]);
  const metrics = getModelMetrics();

  const busiest = curve.reduce((a, b) => (b.forecast.loadPct > a.forecast.loadPct ? b : a));
  const avg = Math.round(curve.reduce((a, s) => a + s.forecast.loadPct, 0) / curve.length);
  const morning = quietestWindow(curve, 7 * 60, 11 * 60);
  const evening = quietestWindow(curve, 16 * 60, 21 * 60);
  const sel = hover !== null ? curve[hover] : null;

  // Compare with leaving 30 min earlier/later than the time the app is planning for
  const nowIdx = curve.findIndex(s => s.minute > clock.minute) - 1;
  const nowSlot = dayIdx === clock.dayIndex && nowIdx >= 0 ? curve[nowIdx] : null;
  const neighbours = nowSlot ? [curve[nowIdx - 1], curve[nowIdx + 1]].filter(Boolean) : [];
  const betterNeighbour = neighbours.sort((a, b) => a.forecast.loadPct - b.forecast.loadPct)[0];

  const pick = (minute: number) => onSelectTimeSlot?.(Math.floor(minute / 60), minute % 60, DAY_NAMES[dayIdx]);

  return (
    <div className="grid gap-6 pb-24 lg:pb-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:grid-rows-[auto_1fr] lg:items-start">
      <section className="lg:row-span-2 min-w-0 bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-xs space-y-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <span className="text-xs font-extrabold text-slate-600 uppercase tracking-widest flex items-center gap-1">
              <BarChart3 className="w-3.5 h-3.5" />{isTa ? 'நெரிசல் போக்குகள்' : 'Crowd trends'}
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">{currentStop.short}</h1>
            <p className="text-xs text-slate-600 max-w-xl">
              {isTa ? 'ஒவ்வொரு 30 நிமிடத்திற்கும் கணிக்கப்பட்ட நடைமேடை நெரிசல்.' : 'Predicted platform crowding every 30 minutes, from the crowd model.'}
            </p>
          </div>
          {onOpenStationModal && (
            <button type="button" onClick={onOpenStationModal} className="min-h-11 px-3 rounded-xl text-sm font-bold text-[#0066B2] hover:bg-blue-50 flex items-center gap-1 cursor-pointer">
              <MapPin className="w-3.5 h-3.5" />{isTa ? 'நிலையத்தை மாற்று' : 'Change station'}
            </button>
          )}
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist">
          {DAY_NAMES.map((d, i) => (
            <button key={d} type="button" role="tab" aria-selected={i === dayIdx} onClick={() => { setDayIdx(i); setHover(null); }}
              className={`min-h-11 min-w-11 px-3 rounded-xl text-sm font-bold shrink-0 cursor-pointer ${i === dayIdx ? 'bg-[#0066B2] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
              {d.slice(0, 3)}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200">
            <div className="text-xs font-extrabold uppercase text-rose-700 flex items-center gap-1"><TrendingUp className="w-3 h-3" />{isTa ? 'அதிக நெரிசல்' : 'Busiest'}</div>
            <div className="text-lg font-extrabold text-slate-900 font-mono">{formatClock(busiest.minute)}</div>
            <div className="text-xs text-slate-600">~{busiest.forecast.loadPct}% {isTa ? 'நெரிசல்' : 'platform load'}</div>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
            <div className="text-xs font-extrabold uppercase text-emerald-700 flex items-center gap-1"><TrendingDown className="w-3 h-3" />{isTa ? 'காலை சிறந்த நேரம்' : 'Quietest morning hour'}</div>
            {morning ? (
              <button type="button" onClick={() => pick(morning.start)} className="text-left cursor-pointer">
                <div className="text-lg font-extrabold text-slate-900 font-mono">{formatClock(morning.start)}–{formatClock(morning.start + 60)}</div>
                <div className="text-xs text-slate-600">~{Math.round(morning.avg)}% · {isTa ? 'திட்டமிட தொடவும்' : 'tap to plan'}</div>
              </button>
            ) : <div className="text-xs text-slate-600">—</div>}
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
            <div className="text-xs font-extrabold uppercase text-emerald-700 flex items-center gap-1"><TrendingDown className="w-3 h-3" />{isTa ? 'மாலை சிறந்த நேரம்' : 'Quietest evening hour'}</div>
            {evening ? (
              <button type="button" onClick={() => pick(evening.start)} className="text-left cursor-pointer">
                <div className="text-lg font-extrabold text-slate-900 font-mono">{formatClock(evening.start)}–{formatClock(evening.start + 60)}</div>
                <div className="text-xs text-slate-600">~{Math.round(evening.avg)}% · {isTa ? 'திட்டமிட தொடவும்' : 'tap to plan'}</div>
              </button>
            ) : <div className="text-xs text-slate-600">—</div>}
          </div>
        </div>

        {nowSlot && betterNeighbour && (
          <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-slate-700 flex items-start gap-2">
            <Clock className="w-4 h-4 text-[#0066B2] shrink-0 mt-0.5" />
            {betterNeighbour.forecast.loadPct < nowSlot.forecast.loadPct - 5
              ? <span>{isTa ? 'பயண நேரத்தை மாற்றினால்: ' : 'Flexible? '}<strong>{formatClock(betterNeighbour.minute)}</strong>{isTa ? ` இல் ~${betterNeighbour.forecast.loadPct}% (இப்போது ~${nowSlot.forecast.loadPct}%).` : ` is predicted at ~${betterNeighbour.forecast.loadPct}% vs ~${nowSlot.forecast.loadPct}% around ${clock.timeLabel}.`}</span>
              : <span>{isTa ? 'அரை மணி நேரம் முன்/பின் சென்றாலும் பெரிய மாற்றம் இல்லை.' : `Leaving 30 minutes earlier or later than ${clock.timeLabel} would not be noticeably quieter.`}</span>}
          </div>
        )}

        {/* Day curve */}
        <div id="day-curve">
          <div
            role="slider" tabIndex={0}
            aria-label={isTa ? 'நாள் முழுவதும் நெரிசல். அம்புக்குறி விசைகளால் நேரத்தை மாற்றவும்.' : 'Crowding through the day. Use arrow keys to move between times.'}
            aria-valuemin={0} aria-valuemax={curve.length - 1} aria-valuenow={hover ?? Math.max(0, nowIdx)}
            aria-valuetext={sel ? `${formatClock(sel.minute)}, ${sel.forecast.level}, about ${sel.forecast.loadPct}%` : undefined}
            onKeyDown={e => {
              const cur = hover ?? Math.max(0, nowIdx);
              if (e.key === 'ArrowRight') { e.preventDefault(); setHover(Math.min(curve.length - 1, cur + 1)); }
              if (e.key === 'ArrowLeft') { e.preventDefault(); setHover(Math.max(0, cur - 1)); }
            }}
            onPointerDown={e => {
              const r = e.currentTarget.getBoundingClientRect();
              setHover(Math.min(curve.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * curve.length))));
            }}
            className="flex items-end gap-[2px] h-40 border-b border-slate-300 cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-[#0066B2] touch-none">
            {curve.map((s, i) => {
              const peak = isPeakTime(dayIdx, s.minute);
              const isNow = nowSlot?.minute === s.minute;
              return (
                <span key={s.minute}
                  className={`flex-1 rounded-t-sm ${barColor(s.forecast.loadPct)} ${hover === i ? 'opacity-100 ring-2 ring-slate-900' : peak ? 'opacity-95' : 'opacity-60'} ${isNow ? 'ring-2 ring-[#0066B2]' : ''}`}
                  style={{ height: `${Math.max(4, s.forecast.loadPct)}%` }} />
              );
            })}
          </div>
          <div className="relative h-5 text-xs text-slate-600 font-semibold font-mono" aria-hidden>
            {curve.map((s, i) => (s.minute % 180 === 0 ? (
              <span key={s.minute} className="absolute -translate-x-1/2" style={{ left: `${((i + 0.5) / curve.length) * 100}%` }}>{String(s.minute / 60).padStart(2, '0')}:00</span>
            ) : null))}
          </div>
          <div className="min-h-16 mt-2" aria-live="polite">
            {sel ? (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="font-extrabold text-slate-900">{DAY_NAMES[dayIdx]} {formatClock(sel.minute)}{isPeakTime(dayIdx, sel.minute) ? (isTa ? ' · உச்ச நேரம்' : ' · peak service') : ''}</div>
                  <div className="text-slate-600">
                    {sel.forecast.level} (~{sel.forecast.loadPct}%) · Low {Math.round(sel.forecast.probabilities.Low * 100)}% / Moderate {Math.round(sel.forecast.probabilities.Moderate * 100)}% / High {Math.round(sel.forecast.probabilities.High * 100)}%
                  </div>
                </div>
                {onSelectTimeSlot && (
                  <button type="button" onClick={() => pick(sel.minute)} className="min-h-11 px-3 rounded-xl bg-[#0066B2] text-white text-sm font-bold shrink-0 cursor-pointer">
                    {isTa ? 'இந்த நேரத்தில் திட்டமிடு' : 'Plan at this time'}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-600 pt-2">{isTa ? 'விவரங்களுக்கு ஒரு பட்டையைத் தொடவும்.' : `Day average ~${avg}%. Tap the chart (or use arrow keys) to see a time. Brighter bars are official peak hours.`}</p>
            )}
          </div>
        </div>
      </section>

      {/* Week heatmap */}
      <section className="min-w-0 bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs">
        <h3 className="text-base font-extrabold text-slate-900">{isTa ? 'வாராந்திர வரைபடம்' : 'Week at a glance'}</h3>
        <p className="text-xs text-slate-600 mb-3">{isTa ? 'ஒவ்வொரு கட்டமும் 30 நிமிடம்.' : 'Each cell is 30 minutes, 05:00 to 23:00. Tap a cell to see it in the day chart.'}</p>
        <div className="space-y-1" aria-hidden>
          {week.map((dayC, d) => (
            <div key={d} className="flex items-center gap-2">
              <span className={`w-9 text-xs font-bold shrink-0 ${d === dayIdx ? 'text-[#0066B2]' : 'text-slate-600'}`}>{DAY_NAMES[d].slice(0, 3)}</span>
              <div className="flex-1 flex gap-[2px] h-6 cursor-pointer"
                onPointerDown={e => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setDayIdx(d);
                  document.getElementById('day-curve')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  setHover(Math.min(dayC.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * dayC.length))));
                }}>
                {dayC.map(s => (
                  <span key={s.minute} className={`flex-1 rounded-[2px] ${cellColor(s.forecast.loadPct)}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-slate-600">
          {[['bg-emerald-200', '<25%'], ['bg-emerald-400', '25–40%'], ['bg-amber-300', '40–55%'], ['bg-amber-500', '55–70%'], ['bg-rose-400', '70–85%'], ['bg-rose-600', '>85%']].map(([c, l]) => (
            <span key={l} className="flex items-center gap-1"><span className={`w-2.5 h-2.5 rounded-sm ${c}`} />{l}</span>
          ))}
        </div>
      </section>

      <section className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          {isTa ? 'இந்தக் கணிப்புகள் செயற்கை (synthetic) பயிற்சித் தரவில் பயிற்றுவிக்கப்பட்ட Random Forest மாதிரியிலிருந்து வருகின்றன. உண்மையான CMRL பயணிகள் எண்ணிக்கை அல்ல.'
            : `These are predictions from a Random Forest classifier trained on synthetic data shaped like typical commuter demand, not real CMRL ridership counts.${metrics?.accuracy_score ? ` Held-out accuracy ${(Number(metrics.accuracy_score) * 100).toFixed(1)}%${metrics.peak_rule_accuracy ? ` vs ${(Number(metrics.peak_rule_accuracy) * 100).toFixed(1)}% for a simple peak-hour rule` : ''}.` : ''}`}
        </span>
      </section>
    </div>
  );
};
