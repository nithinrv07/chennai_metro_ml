import React, { useState } from 'react';
import { X, CheckCircle2, Send } from 'lucide-react';
import { UserProfile } from '../types';
import { PlannedTrain } from '../utils/journeyEngine';
import { stationName, stationShort, formatClock } from '../utils/network';
import { submitTripFeedback, MLFeedbackPayload } from '../utils/mlApi';
import { useClock } from '../clock';

interface TripCompletedModalProps {
  bus: PlannedTrain;
  profile: UserProfile;
  onClose: () => void;
  onFeedbackSubmitted: (updatedProfile: UserProfile) => void;
}

type Felt = MLFeedbackPayload['actualCrowd'];

const OPTIONS: { level: Felt; label: string; desc: string }[] = [
  { level: 'Low', label: 'Quiet', desc: 'Easy to find a seat' },
  { level: 'Moderate', label: 'Moderate', desc: 'Some people standing' },
  { level: 'High', label: 'Crowded', desc: 'Standing only, boarded fine' },
  { level: 'Very High', label: 'Packed', desc: 'Hard to board or had to wait' },
];

/** Chennai calendar date (YYYY-MM-DD) of the most recent `dayIndex` (0 = Monday), today included. */
function recentDateFor(dayIndex: number): string {
  const now = new Date();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'long' }).format(now);
  const todayIdx = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].indexOf(weekday);
  const back = (todayIdx - dayIndex + 7) % 7;
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

export const TripCompletedModal: React.FC<TripCompletedModalProps> = ({ bus, profile, onClose, onFeedbackSubmitted }) => {
  const clock = useClock();
  const [felt, setFelt] = useState<Felt | null>(null);
  const [boarded, setBoarded] = useState(true);
  const [seat, setSeat] = useState(false);
  const [state, setState] = useState<'form' | 'sending' | 'saved' | 'offline'>('form');

  const submit = async () => {
    if (!felt) return;
    setState('sending');
    const res = await submitTripFeedback({
      tripId: `trip-${Date.now()}`,
      trainId: bus.routeNumber,
      station_name: stationName(bus.boardStationId),
      predictedProbability: bus.boardingProbability,
      actualCrowd: felt,
      boardingSucceeded: boarded,
      seatSecured: seat,
      tripLocalTime: `${recentDateFor(clock.dayIndex)}T${String(Math.floor(bus.departMinute / 60)).padStart(2, '0')}:${String(bus.departMinute % 60).padStart(2, '0')}:00`,
    });
    if (res?.success) {
      onFeedbackSubmitted({ ...profile, contributionsCount: profile.contributionsCount + 1 });
      setState('saved');
    } else {
      setState('offline');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Rate your trip">
      <div className="bg-white border border-slate-200 w-full max-w-md rounded-3xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 cursor-pointer">
          <X className="w-4 h-4" />
        </button>

        {state === 'saved' || state === 'offline' ? (
          <div className="text-center space-y-3 py-4">
            <CheckCircle2 className={`w-10 h-10 mx-auto ${state === 'saved' ? 'text-emerald-600' : 'text-slate-600'}`} />
            <h2 className="text-lg font-extrabold text-slate-900">{state === 'saved' ? 'Thanks, report saved' : 'Could not save your report'}</h2>
            <p className="text-sm text-slate-600">
              {state === 'saved'
                ? 'Your report is stored and will be included the next time the crowd model is retrained.'
                : 'The crowd-model service is not running in this deployment, so reports cannot be stored.'}
            </p>
            <button type="button" onClick={onClose} className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer">Done</button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="pr-10">
              <h2 className="text-lg font-extrabold text-slate-900">How crowded was it?</h2>
              <p className="text-xs text-slate-600">
                {bus.routeNumber} from {stationShort(bus.boardStationId)} at {formatClock(bus.departMinute)}. We predicted {bus.crowdLevel.toLowerCase()} (~{bus.capacityPercentage}%).
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {OPTIONS.map(o => (
                <button key={o.level} type="button" onClick={() => setFelt(o.level)} aria-pressed={felt === o.level}
                  className={`p-3 rounded-2xl border text-left cursor-pointer ${felt === o.level ? 'border-[#0066B2] bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <div className="text-sm font-extrabold text-slate-900">{o.label}</div>
                  <div className="text-xs text-slate-600">{o.desc}</div>
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={boarded} onChange={e => setBoarded(e.target.checked)} className="accent-[#0066B2]" />
              I got on the first train that came
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={seat} onChange={e => setSeat(e.target.checked)} className="accent-[#0066B2]" />
              I got a seat
            </label>
            <button type="button" onClick={submit} disabled={!felt || state === 'sending'}
              className="w-full py-3 rounded-2xl bg-[#0066B2] text-white font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer">
              <Send className="w-4 h-4" />{state === 'sending' ? 'Sending…' : 'Send report'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
