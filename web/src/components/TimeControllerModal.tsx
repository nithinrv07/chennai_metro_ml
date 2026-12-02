import React, { useState } from 'react';
import { X, Clock } from 'lucide-react';
import { TimeMode, DayOfWeek, TIME_PRESETS } from '../utils/timeManager';
import { DAY_NAMES } from '../utils/network';
import { Language } from '../types';

interface TimeControllerModalProps {
  currentMode: TimeMode;
  dayName: DayOfWeek;
  hours: number;
  minutes: number;
  isPeak: boolean;
  peakLabel: string;
  language?: Language;
  /** Minutes the commuter needs to reach the platform when leaving now. */
  walkMinutes: number;
  onChangeWalk: (minutes: number) => void;
  onClose: () => void;
  onSelectPreset: (mode: TimeMode, hours: number, minutes: number) => void;
  onSetLiveClock: () => void;
  onSetCustomTime: (hours: number, minutes: number, dayName: DayOfWeek) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

const WALK_OPTIONS = [0, 2, 5, 10, 15, 20];

const DAY_TA: Record<string, string> = {
  Monday: 'திங்கள்', Tuesday: 'செவ்வாய்', Wednesday: 'புதன்', Thursday: 'வியாழன்', Friday: 'வெள்ளி', Saturday: 'சனி', Sunday: 'ஞாயிறு',
};

const PRESET_TA: Record<string, { label: string; sublabel: string }> = {
  rush_morning: { label: 'காலை நெரிசல்', sublabel: 'அதிகாரப்பூர்வ உச்ச நேரம் 08:00 - 11:00' },
  midday: { label: 'மதியம்', sublabel: 'உச்சமற்ற நேரம், 7 நிமிடத்திற்கு ஒரு ரயில்' },
  rush_evening: { label: 'மாலை நெரிசல்', sublabel: 'அதிகாரப்பூர்வ உச்ச நேரம் 17:00 - 20:00' },
  late_evening: { label: 'இரவு', sublabel: '22:00 க்குப் பிறகு 15 நிமிடத்திற்கு ஒரு ரயில்' },
};

/** Leave now, or plan for another day and time. */
export const TimeControllerModal: React.FC<TimeControllerModalProps> = ({
  currentMode, dayName, hours, minutes, language = 'en', walkMinutes, onChangeWalk, onClose, onSelectPreset, onSetLiveClock, onSetCustomTime,
}) => {
  const isTa = language === 'ta';
  const tr = (en: string, ta: string) => (isTa ? ta : en);
  const [day, setDay] = useState<DayOfWeek>(dayName);
  const [time, setTime] = useState(`${pad(hours)}:${pad(minutes)}`);
  const [h, m] = time.split(':').map(Number);
  const valid = !Number.isNaN(h) && !Number.isNaN(m);
  const closed = valid && (h < 5 || h >= 23);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={tr('When are you travelling?', 'எப்போது பயணம்?')}>
      <div className="animate-fade-up bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto space-y-5">
        <button type="button" onClick={onClose} aria-label={tr('Close', 'மூடு')} className="absolute top-3 right-3 w-11 h-11 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer">
          <X className="w-5 h-5" />
        </button>
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2 pr-12"><Clock className="w-5 h-5 text-[#0066B2]" />{tr('When are you travelling?', 'எப்போது பயணம்?')}</h2>

        <button type="button" onClick={() => { onSetLiveClock(); onClose(); }} aria-pressed={currentMode === 'live'}
          className={`w-full min-h-12 px-4 rounded-2xl border text-left text-sm font-bold cursor-pointer ${currentMode === 'live' ? 'border-[#0066B2] bg-blue-50 text-[#0066B2]' : 'border-slate-200 hover:bg-slate-50 text-slate-900'}`}>
          {tr('Leave now', 'இப்போதே புறப்படு')}
        </button>

        <fieldset>
          <legend className="text-sm font-bold text-slate-700 mb-1">{tr('Time to reach the platform', 'நடைமேடையை அடைய ஆகும் நேரம்')}</legend>
          <p className="text-xs text-slate-600 mb-2">{tr('Includes walking to the station, the ticket and the stairs. Trains you cannot reach in time are not suggested.', 'நிலையத்திற்கு நடை, டிக்கெட், படிக்கட்டு உட்பட. நேரத்தில் அடைய முடியாத ரயில்கள் பரிந்துரைக்கப்படாது.')}</p>
          <div className="grid grid-cols-6 gap-1.5">
            {WALK_OPTIONS.map(w => (
              <button key={w} type="button" onClick={() => onChangeWalk(w)} aria-pressed={walkMinutes === w}
                aria-label={w === 0 ? tr('Already on the platform', 'ஏற்கனவே நடைமேடையில்') : tr(`${w} minutes`, `${w} நிமிடங்கள்`)}
                className={`min-h-11 rounded-xl border text-sm font-bold cursor-pointer ${walkMinutes === w ? 'border-[#0066B2] bg-blue-50 text-[#0066B2]' : 'border-slate-200 hover:bg-slate-50 text-slate-800'}`}>
                {w === 0 ? tr('On it', 'இங்கே') : w}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-600 mt-1">{tr('Minutes. Used only when leaving now.', 'நிமிடங்கள். "இப்போதே புறப்படு" க்கு மட்டும்.')}</p>
        </fieldset>

        <div>
          <h3 className="text-sm font-bold text-slate-700 mb-2">{tr('Or plan for a typical time today', 'அல்லது இன்றைய வழக்கமான நேரம்')}</h3>
          <div className="grid grid-cols-2 gap-2">
            {TIME_PRESETS.map(p => (
              <button key={p.id} type="button" onClick={() => { onSelectPreset(p.id, p.hours, p.minutes); onClose(); }} aria-pressed={currentMode === p.id}
                className={`min-h-14 px-3 py-2 rounded-2xl border text-left cursor-pointer ${currentMode === p.id ? 'border-[#0066B2] bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                <span className="block text-sm font-bold text-slate-900">{isTa ? PRESET_TA[p.id]?.label ?? p.label : p.label} · {p.timeStr}</span>
                <span className="block text-xs text-slate-600">{isTa ? PRESET_TA[p.id]?.sublabel ?? p.sublabel : p.sublabel}</span>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={e => { e.preventDefault(); if (valid) { onSetCustomTime(h, m, day); onClose(); } }}>
          <h3 className="text-sm font-bold text-slate-700 mb-2">{tr('Or pick a day and time', 'அல்லது நாள், நேரம் தேர்வு செய்யவும்')}</h3>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="sr-only">{tr('Day', 'நாள்')}</span>
              <select value={day} onChange={e => setDay(e.target.value as DayOfWeek)}
                className="w-full min-h-12 bg-slate-50 border border-slate-200 rounded-xl px-3 text-sm">
                {DAY_NAMES.map(d => <option key={d} value={d}>{isTa ? DAY_TA[d] : d}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="sr-only">{tr('Time', 'நேரம்')}</span>
              <input type="time" value={time} onChange={e => setTime(e.target.value)} required
                className="w-full min-h-12 bg-slate-50 border border-slate-200 rounded-xl px-3 text-sm" />
            </label>
          </div>
          {closed && <p className="text-xs text-amber-800 mt-2">{tr('The metro runs 05:00 to 23:00. No trains run at that time.', 'மெட்ரோ 05:00 முதல் 23:00 வரை இயங்கும். அந்த நேரத்தில் ரயில் இல்லை.')}</p>}
          <button type="submit" disabled={!valid}
            className="mt-3 w-full min-h-12 rounded-2xl bg-[#0066B2] text-white font-bold text-sm disabled:opacity-40 cursor-pointer">
            {tr(`Plan for ${day.slice(0, 3)} ${valid ? time : ''}`, `${DAY_TA[day]} ${valid ? time : ''} க்குத் திட்டமிடு`)}
          </button>
        </form>
      </div>
    </div>
  );
};
