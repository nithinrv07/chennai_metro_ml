import React, { useState } from 'react';
import { X, Clock } from 'lucide-react';
import { TimeMode, DayOfWeek, TIME_PRESETS } from '../utils/timeManager';
import { DAY_NAMES } from '../utils/network';

interface TimeControllerModalProps {
  currentMode: TimeMode;
  dayName: DayOfWeek;
  hours: number;
  minutes: number;
  isPeak: boolean;
  peakLabel: string;
  onClose: () => void;
  onSelectPreset: (mode: TimeMode, hours: number, minutes: number) => void;
  onSetLiveClock: () => void;
  onSetCustomTime: (hours: number, minutes: number, dayName: DayOfWeek) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Leave now, or plan for another day and time. */
export const TimeControllerModal: React.FC<TimeControllerModalProps> = ({
  currentMode, dayName, hours, minutes, onClose, onSelectPreset, onSetLiveClock, onSetCustomTime,
}) => {
  const [day, setDay] = useState<DayOfWeek>(dayName);
  const [time, setTime] = useState(`${pad(hours)}:${pad(minutes)}`);
  const [h, m] = time.split(':').map(Number);
  const valid = !Number.isNaN(h) && !Number.isNaN(m);
  const closed = valid && (h < 5 || h >= 23);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label="When are you travelling?">
      <div className="animate-fade-up bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto space-y-5">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 w-11 h-11 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer">
          <X className="w-5 h-5" />
        </button>
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2 pr-12"><Clock className="w-5 h-5 text-[#0066B2]" />When are you travelling?</h2>

        <button type="button" onClick={() => { onSetLiveClock(); onClose(); }} aria-pressed={currentMode === 'live'}
          className={`w-full min-h-12 px-4 rounded-2xl border text-left text-sm font-bold cursor-pointer ${currentMode === 'live' ? 'border-[#0066B2] bg-blue-50 text-[#0066B2]' : 'border-slate-200 hover:bg-slate-50 text-slate-900'}`}>
          Leave now
        </button>

        <div>
          <h3 className="text-sm font-bold text-slate-700 mb-2">Or plan for a typical time today</h3>
          <div className="grid grid-cols-2 gap-2">
            {TIME_PRESETS.map(p => (
              <button key={p.id} type="button" onClick={() => { onSelectPreset(p.id, p.hours, p.minutes); onClose(); }} aria-pressed={currentMode === p.id}
                className={`min-h-14 px-3 py-2 rounded-2xl border text-left cursor-pointer ${currentMode === p.id ? 'border-[#0066B2] bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                <span className="block text-sm font-bold text-slate-900">{p.label} · {p.timeStr}</span>
                <span className="block text-xs text-slate-600">{p.sublabel}</span>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={e => { e.preventDefault(); if (valid) { onSetCustomTime(h, m, day); onClose(); } }}>
          <h3 className="text-sm font-bold text-slate-700 mb-2">Or pick a day and time</h3>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="sr-only">Day</span>
              <select value={day} onChange={e => setDay(e.target.value as DayOfWeek)}
                className="w-full min-h-12 bg-slate-50 border border-slate-200 rounded-xl px-3 text-sm">
                {DAY_NAMES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="sr-only">Time</span>
              <input type="time" value={time} onChange={e => setTime(e.target.value)} required
                className="w-full min-h-12 bg-slate-50 border border-slate-200 rounded-xl px-3 text-sm" />
            </label>
          </div>
          {closed && <p className="text-xs text-amber-800 mt-2">The metro runs 05:00 to 23:00. No trains run at that time.</p>}
          <button type="submit" disabled={!valid}
            className="mt-3 w-full min-h-12 rounded-2xl bg-[#0066B2] text-white font-bold text-sm disabled:opacity-40 cursor-pointer">
            Plan for {day.slice(0, 3)} {valid ? time : ''}
          </button>
        </form>
      </div>
    </div>
  );
};
