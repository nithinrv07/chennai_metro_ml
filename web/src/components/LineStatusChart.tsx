import React, { useMemo, useState } from 'react';
import { Activity, MapPin } from 'lucide-react';
import { Language, RouteStop } from '../types';
import { stopById } from '../data/transitData';
import { LINES, LineId, stationShort } from '../utils/network';
import { forecast } from '../utils/crowdModel';
import { useClock } from '../clock';

interface LineStatusChartProps {
  currentStop: RouteStop;
  language?: Language;
  /** Called with the station picked from the chart (e.g. to show it on the map). */
  onSelectStation?: (station: RouteStop) => void;
}

const barColor = (load: number) => (load < 40 ? 'bg-emerald-500' : load < 70 ? 'bg-amber-500' : 'bg-rose-500');

/**
 * Predicted platform crowding along each line. The bar strip is one large
 * touch area (tap anywhere on it); the busiest stations are also listed as
 * buttons so the chart works with a keyboard and screen reader.
 */
export const LineStatusChart: React.FC<LineStatusChartProps> = ({ currentStop, language = 'en', onSelectStation }) => {
  const clock = useClock();
  const isTa = language === 'ta';
  const tr = (en: string, ta: string) => (isTa ? ta : en);
  const [selected, setSelected] = useState<string | null>(null);

  const lines = useMemo(() => (['blue', 'green'] as LineId[]).map(line => {
    const stations = LINES[line].map(id => ({ id, f: forecast(id, clock.dayIndex, clock.minute) }));
    const avg = Math.round(stations.reduce((a, s) => a + s.f.loadPct, 0) / stations.length);
    const busiest = [...stations].sort((a, b) => b.f.loadPct - a.f.loadPct).slice(0, 3);
    return { line, stations, avg, busiest };
  }), [clock.dayIndex, clock.minute, clock.modelVersion]);

  const sel = selected ? lines.flatMap(l => l.stations).find(s => s.id === selected) : null;

  return (
    <section className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-xs" aria-labelledby="network-crowding">
      <div className="flex items-start gap-3 mb-4">
        <Activity className="w-5 h-5 text-[#0066B2] shrink-0 mt-0.5" aria-hidden />
        <div>
          <h2 id="network-crowding" className="text-base font-extrabold text-slate-900">{tr('Crowding along each line', 'ஒவ்வொரு வழித்தடத்திலும் நெரிசல்')}</h2>
          <p className="text-sm text-slate-600">{tr(`Predicted platform crowding at ${clock.timeLabel}. Tap the chart for a station.`, `${clock.timeLabel} க்கு கணிக்கப்பட்ட நெரிசல்.`)}</p>
        </div>
      </div>

      <div className="space-y-6">
        {lines.map(({ line, stations, avg, busiest }) => {
          const name = line === 'blue' ? tr('Blue Line', 'நீல வழித்தடம்') : tr('Green Line', 'பச்சை வழித்தடம்');
          return (
            <div key={line}>
              <div className="flex items-center justify-between text-sm mb-2 gap-2">
                <span className="font-extrabold flex items-center gap-1.5">
                  <span className={`w-3 h-3 rounded-full ${line === 'blue' ? 'bg-[#0066B2]' : 'bg-emerald-600'}`} aria-hidden />{name}
                </span>
                <span className="text-slate-700">{tr('average', 'சராசரி')} <strong className="font-mono">{avg}%</strong></span>
              </div>
              <div
                role="img"
                aria-label={tr(`${name}: average ${avg}%. Busiest ${busiest.map(b => `${stationShort(b.id)} ${b.f.loadPct}%`).join(', ')}.`, name)}
                onClick={e => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const i = Math.min(stations.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * stations.length)));
                  setSelected(stations[i].id);
                }}
                className="flex items-end gap-[2px] h-24 border-b border-slate-300 cursor-pointer">
                {stations.map(s => (
                  <span key={s.id}
                    className={`flex-1 rounded-t-sm ${barColor(s.f.loadPct)} ${s.id === selected ? 'ring-2 ring-slate-900' : ''} ${s.id === currentStop.id ? 'outline-2 outline-[#0066B2] outline-offset-1' : ''}`}
                    style={{ height: `${Math.max(6, Math.min(100, s.f.loadPct))}%` }} />
                ))}
              </div>
              <div className="flex justify-between text-xs text-slate-600 mt-1">
                <span>{stationShort(stations[0].id)}</span>
                <span>{stationShort(stations[stations.length - 1].id)}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-700">{tr('Busiest:', 'அதிகம்:')}</span>
                {busiest.map(b => (
                  <button key={b.id} type="button" onClick={() => setSelected(b.id)} aria-pressed={selected === b.id}
                    className="min-h-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-800 cursor-pointer">
                    {stationShort(b.id)} {b.f.loadPct}%
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div aria-live="polite">
        {sel && (
          <div className="mt-4 p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
            <div className="text-sm">
              <div className="font-extrabold text-slate-900">{stationShort(sel.id)}</div>
              <div className="text-slate-700">{sel.f.level} · ~{sel.f.loadPct}% {tr('platform load', 'நெரிசல்')}</div>
            </div>
            {onSelectStation && (
              <button type="button" onClick={() => { const st = stopById(sel.id); if (st) onSelectStation(st); }}
                className="min-h-11 px-3 rounded-xl bg-[#0066B2] text-white text-sm font-bold flex items-center gap-1 cursor-pointer shrink-0">
                <MapPin className="w-4 h-4" aria-hidden />{tr('Show on map', 'வரைபடத்தில் காட்டு')}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-emerald-500" aria-hidden />{tr('Low', 'குறைவு')} (&lt;40%)</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-amber-500" aria-hidden />{tr('Moderate', 'நடுத்தரம்')} (40–70%)</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-rose-500" aria-hidden />{tr('High', 'அதிகம்')} (&gt;70%)</span>
      </div>
    </section>
  );
};
