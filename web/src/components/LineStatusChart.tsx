import React, { useMemo, useState } from 'react';
import { Activity, MapPin } from 'lucide-react';
import { Language, RouteStop } from '../types';
import { stopById } from '../data/transitData';
import { LINES, LineId, stationShort } from '../utils/network';
import { forecast } from '../utils/crowdModel';
import { useClock } from '../clock';

interface LineStatusChartProps {
  currentStop: RouteStop;
  onSelectStation?: (station: RouteStop) => void;
  language?: Language;
}

const barColor = (load: number) => (load < 40 ? 'bg-emerald-500' : load < 70 ? 'bg-amber-500' : 'bg-rose-500');

export const LineStatusChart: React.FC<LineStatusChartProps> = ({ currentStop, onSelectStation, language = 'en' }) => {
  const clock = useClock();
  const isTa = language === 'ta';
  const [selected, setSelected] = useState<{ line: LineId; id: string } | null>(null);

  const lines = useMemo(() => (['blue', 'green'] as LineId[]).map(line => {
    const stations = LINES[line].map(id => ({ id, f: forecast(id, clock.dayIndex, clock.minute) }));
    const avg = Math.round(stations.reduce((a, s) => a + s.f.loadPct, 0) / stations.length);
    const busiest = stations.reduce((a, b) => (b.f.loadPct > a.f.loadPct ? b : a));
    return { line, stations, avg, busiest };
  }), [clock.dayIndex, clock.minute, clock.modelVersion]);

  const sel = selected && lines.find(l => l.line === selected.line)?.stations.find(s => s.id === selected.id);

  return (
    <section className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-xs" aria-label="Predicted crowding across the network">
      <div className="flex items-start gap-3 mb-4">
        <div className="p-2 rounded-xl bg-blue-50 text-[#0066B2] shrink-0"><Activity className="w-5 h-5" /></div>
        <div>
          <h3 className="text-base font-black text-slate-900 tracking-tight">{isTa ? 'வலையமைப்பு நெரிசல்' : 'Network crowding'}</h3>
          <p className="text-xs text-slate-500">
            {isTa ? `${clock.timeLabel} க்கு ஒவ்வொரு நிலையத்திலும் கணிக்கப்பட்ட நடைமேடை நெரிசல். ஒரு பட்டையைத் தொடவும்.`
              : `Predicted platform crowding at every station for ${clock.timeLabel}. Tap a bar for details.`}
          </p>
        </div>
      </div>

      <div className="space-y-5">
        {lines.map(({ line, stations, avg, busiest }) => (
          <div key={line}>
            <div className="flex items-center justify-between text-xs mb-2 gap-2">
              <span className="font-black flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${line === 'blue' ? 'bg-[#0066B2]' : 'bg-emerald-600'}`} />
                {line === 'blue' ? (isTa ? 'நீல வழித்தடம்' : 'Blue Line') : (isTa ? 'பச்சை வழித்தடம்' : 'Green Line')}
              </span>
              <span className="text-slate-500 text-right">
                {isTa ? 'சராசரி' : 'avg'} <strong className="text-slate-900 font-mono">{avg}%</strong> · {isTa ? 'அதிகம்' : 'busiest'} <strong className="text-slate-900">{stationShort(busiest.id)}</strong>
              </span>
            </div>
            <div className="flex items-end gap-[2px] h-24 border-b border-slate-200" role="list">
              {stations.map(s => {
                const isCurrent = s.id === currentStop.id;
                const isSel = selected?.id === s.id && selected.line === line;
                return (
                  <button key={s.id} type="button" role="listitem"
                    onClick={() => setSelected(isSel ? null : { line, id: s.id })}
                    aria-label={`${stationShort(s.id)}: ${s.f.level}, about ${s.f.loadPct}% platform load`}
                    title={`${stationShort(s.id)} · ${s.f.loadPct}%`}
                    className="flex-1 h-full flex flex-col justify-end cursor-pointer group min-w-0">
                    <span className={`block w-full rounded-t-sm transition-all ${barColor(s.f.loadPct)} ${isSel ? 'opacity-100 ring-2 ring-slate-900' : 'opacity-80 group-hover:opacity-100'} ${isCurrent ? 'ring-2 ring-[#0066B2]' : ''}`}
                      style={{ height: `${Math.max(6, Math.min(100, s.f.loadPct))}%` }} />
                  </button>
                );
              })}
            </div>
            <div className="flex justify-between text-[10px] text-slate-400 font-semibold mt-1">
              <span>{stationShort(stations[0].id)}</span>
              <span>{stationShort(stations[stations.length - 1].id)}</span>
            </div>
          </div>
        ))}
      </div>

      {sel && (
        <div className="mt-4 p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-black text-slate-900">{stationShort(sel.id)}</div>
            <div className="text-slate-500">
              {sel.f.level} · ~{sel.f.loadPct}% {isTa ? 'நடைமேடை நெரிசல்' : 'platform load'} · {sel.f.confidence}% {isTa ? 'உறுதி' : 'confidence'}
            </div>
          </div>
          {onSelectStation && sel.id !== currentStop.id && (
            <button type="button" onClick={() => { const st = stopById(sel.id); if (st) onSelectStation(st); setSelected(null); }}
              className="px-3 py-1.5 rounded-xl bg-[#0066B2] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0">
              <MapPin className="w-3 h-3" />{isTa ? 'இங்கிருந்து புறப்படு' : 'Start from here'}
            </button>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[10px] font-semibold text-slate-500">
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />{isTa ? 'குறைவு' : 'Low'} (&lt;40%)</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />{isTa ? 'நடுத்தரம்' : 'Moderate'} (40–70%)</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />{isTa ? 'அதிகம்' : 'High'} (&gt;70%)</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm ring-2 ring-[#0066B2]" />{isTa ? 'உங்கள் நிலையம்' : 'Your station'}</span>
      </div>
    </section>
  );
};
