import React, { useEffect, useMemo, useState } from 'react';
import { Search, X, Check, Landmark } from 'lucide-react';
import { Language, RouteStop } from '../types';
import { ALL_METRO_STATIONS, POPULAR_DESTINATIONS, stopById } from '../data/transitData';
import { forecast } from '../utils/crowdModel';
import { stationShort } from '../utils/network';
import { lineStyle } from '../utils/lineStyle';
import { useClock } from '../clock';
import { crowdDotClass } from './HomeDashboard';

interface StationSelectModalProps {
  mode: 'from' | 'to';
  /** The station currently chosen for this field. */
  selectedId?: string;
  language?: Language;
  onSelectStation: (station: RouteStop) => void;
  onClose: () => void;
}

type LineFilter = 'all' | 'blue' | 'green' | 'yellow' | 'interchange';

export const StationSelectModal: React.FC<StationSelectModalProps> = ({ mode, selectedId, language = 'en', onSelectStation, onClose }) => {
  const clock = useClock();
  const isTa = language === 'ta';
  const tr = (en: string, ta: string) => (isTa ? ta : en);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LineFilter>('all');
  const q = query.trim().toLowerCase();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const stations = useMemo(() => ALL_METRO_STATIONS.filter(s => {
    if (q && !`${s.name} ${s.short} ${s.tamilName ?? ''}`.toLowerCase().includes(q)) return false;
    if (filter === 'interchange') return s.interchange;
    if (filter === 'blue' || filter === 'green' || filter === 'yellow') return s.lines.includes(filter);
    return true;
  }).map(s => ({ s, f: forecast(s.id, clock.dayIndex, clock.minute) })), [q, filter, clock.dayIndex, clock.minute, clock.modelVersion]);

  const places = mode === 'to' && filter === 'all'
    ? POPULAR_DESTINATIONS.filter(d => !q || `${d.label} ${d.category}`.toLowerCase().includes(q))
    : [];

  const filters: [LineFilter, string][] = [['all', tr('All', 'அனைத்தும்')], ['blue', tr('Blue Line', 'நீலம்')], ['green', tr('Green Line', 'பச்சை')], ['yellow', tr('Yellow Line', 'மஞ்சள்')], ['interchange', tr('Interchanges', 'சந்திப்புகள்')]];
  const title = mode === 'from' ? tr('Where are you starting?', 'எங்கிருந்து புறப்படுகிறீர்கள்?') : tr('Where are you going?', 'எங்கே செல்கிறீர்கள்?');

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="animate-fade-up bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl relative flex flex-col h-[88vh] sm:h-auto sm:max-h-[88vh]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-3">
          <h2 className="text-lg font-extrabold text-slate-900 flex-1">{title}</h2>
          <button type="button" onClick={onClose} aria-label={tr('Close', 'மூடு')} className="w-11 h-11 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative mb-2">
          <Search className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
          <input autoFocus value={query} onChange={e => setQuery(e.target.value)} aria-label={tr('Search stations and places', 'தேடு')}
            placeholder={mode === 'to' ? tr('Station or place, e.g. Airport, Marina', 'நிலையம் அல்லது இடம்') : tr('Search in English or தமிழ்', 'தேடு')}
            className="w-full min-h-12 bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 text-base focus:outline-none focus:border-blue-600" />
        </div>
        <div className="flex gap-1.5 mb-2 overflow-x-auto pb-1">
          {filters.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id}
              className={`min-h-11 px-3.5 rounded-xl text-sm font-bold shrink-0 cursor-pointer ${filter === id ? 'bg-[#0066B2] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto flex-1 -mx-1 px-1">
          {places.length > 0 && (
            <>
              <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wide px-2 pt-2 pb-1">{tr('Popular places', 'பிரபல இடங்கள்')}</h3>
              <ul className="mb-2">
                {places.map(d => (
                  <li key={d.id}>
                    <button type="button" onClick={() => { const st = stopById(d.stationId); if (st) onSelectStation(st); }}
                      className="w-full min-h-14 px-2 py-2 flex items-center gap-3 text-left rounded-xl hover:bg-slate-50 cursor-pointer">
                      <Landmark className="w-4 h-4 text-slate-600 shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-slate-900 truncate">{d.label}</span>
                        <span className="block text-xs text-slate-600 truncate">{d.category} · {stationShort(d.stationId)} {tr('station', 'நிலையம்')}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wide px-2 pt-2 pb-1">{tr('Stations', 'நிலையங்கள்')}</h3>
            </>
          )}
          <ul className="divide-y divide-slate-100">
            {stations.map(({ s, f }) => {
              const active = s.id === selectedId;
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => onSelectStation(s)} aria-current={active || undefined}
                    className={`w-full min-h-14 px-2 py-2 flex items-center justify-between gap-3 text-left rounded-xl cursor-pointer ${active ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-slate-900 truncate">{s.short}</span>
                      <span className="block text-xs text-slate-600 truncate">
                        {s.tamilName ? `${s.tamilName} · ` : ''}{s.lines.map(l => tr(lineStyle(l).shortEn, lineStyle(l).shortTa)).join(' + ')}{s.interchange ? tr(' · interchange', ' · சந்திப்பு') : ''}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0 text-xs text-slate-700">
                      <span className={`w-2.5 h-2.5 rounded-full ${crowdDotClass(f.level)}`} aria-hidden />{f.level}
                      {active && <Check className="w-4 h-4 text-[#0066B2]" aria-label={tr('selected', 'தேர்ந்தெடுக்கப்பட்டது')} />}
                    </span>
                  </button>
                </li>
              );
            })}
            {stations.length === 0 && places.length === 0 && <li className="py-6 text-center text-sm text-slate-600">{tr(`No station or place matches “${query}”.`, 'பொருந்தவில்லை.')}</li>}
          </ul>
          <p className="text-xs text-slate-600 px-2 py-2">{tr(`Dot: predicted platform crowd at ${clock.timeLabel}.`, `புள்ளி: ${clock.timeLabel} க்கு கணிக்கப்பட்ட நெரிசல்.`)}</p>
        </div>
      </div>
    </div>
  );
};
