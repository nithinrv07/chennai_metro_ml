import React, { useMemo, useState } from 'react';
import { Search, X, Check } from 'lucide-react';
import { RouteStop } from '../types';
import { ALL_METRO_STATIONS } from '../data/transitData';
import { forecast } from '../utils/crowdModel';
import { useClock } from '../clock';
import { crowdDotClass } from './HomeDashboard';

interface StationSelectModalProps {
  currentStop: RouteStop;
  onSelectStation: (station: RouteStop) => void;
  onClose: () => void;
}

type LineFilter = 'all' | 'blue' | 'green' | 'interchange';

export const StationSelectModal: React.FC<StationSelectModalProps> = ({ currentStop, onSelectStation, onClose }) => {
  const clock = useClock();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LineFilter>('all');

  const stations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_METRO_STATIONS.filter(s => {
      if (q && !`${s.name} ${s.short} ${s.tamilName ?? ''}`.toLowerCase().includes(q)) return false;
      if (filter === 'interchange') return s.interchange;
      if (filter === 'blue' || filter === 'green') return s.lines.includes(filter);
      return true;
    }).map(s => ({ s, f: forecast(s.id, clock.dayIndex, clock.minute) }));
  }, [query, filter, clock.dayIndex, clock.minute, clock.modelVersion]);

  const filters: [LineFilter, string][] = [['all', 'All'], ['blue', 'Blue Line'], ['green', 'Green Line'], ['interchange', 'Interchanges']];

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Choose your start station">
      <div className="bg-white border border-slate-200 w-full max-w-xl rounded-3xl p-5 sm:p-6 shadow-2xl relative flex flex-col max-h-[90vh]">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-5 right-5 p-2 rounded-full bg-slate-100 hover:bg-slate-200 cursor-pointer">
          <X className="w-4 h-4" />
        </button>
        <h2 className="text-lg font-black text-slate-900 pr-10">Where are you starting?</h2>
        <p className="text-xs text-slate-500 mb-3">{ALL_METRO_STATIONS.length} stations · dot shows predicted platform crowd at {clock.timeLabel}</p>

        <div className="relative mb-3">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search in English or தமிழ்" aria-label="Search stations"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-blue-500" />
        </div>
        <div className="flex gap-1.5 mb-3 overflow-x-auto">
          {filters.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${filter === id ? 'bg-[#0066B2] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
              {label}
            </button>
          ))}
        </div>

        <ul className="overflow-y-auto flex-1 divide-y divide-slate-100 -mx-1">
          {stations.map(({ s, f }) => {
            const active = s.id === currentStop.id;
            return (
              <li key={s.id}>
                <button type="button" onClick={() => onSelectStation(s)}
                  className={`w-full px-2 py-2.5 flex items-center justify-between gap-3 text-left rounded-xl cursor-pointer ${active ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-slate-900 truncate">{s.short}</span>
                    <span className="block text-[11px] text-slate-500 truncate">
                      {s.tamilName ? `${s.tamilName} · ` : ''}{s.lines.map(l => (l === 'blue' ? 'Blue' : 'Green')).join(' + ')}{s.interchange ? ' · interchange' : ''}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0 text-[11px] text-slate-500">
                    <span className={`w-2.5 h-2.5 rounded-full ${crowdDotClass(f.level)}`} />{f.level}
                    {active && <Check className="w-4 h-4 text-[#0066B2]" />}
                  </span>
                </button>
              </li>
            );
          })}
          {stations.length === 0 && <li className="py-6 text-center text-sm text-slate-500">No station matches “{query}”.</li>}
        </ul>
      </div>
    </div>
  );
};
