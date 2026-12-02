import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles, ArrowRight, Clock, Armchair, TrainFront, CreditCard, Repeat, MapPin, Send, MessageSquare, Flag, Users,
} from 'lucide-react';
import { Language, RouteStop } from '../types';
import { TripPlan, PlannedTrain, coachAdvice } from '../utils/journeyEngine';
import { formatClock, stationShort, resolveStation } from '../utils/network';
import { getCrowdAccessibleLabel } from '../utils/translations';
import { crowdDotClass } from './HomeDashboard';
import { useClock } from '../clock';

interface SmartCoachProps {
  plan: TripPlan;
  selectedTrain: PlannedTrain | null;
  currentStop: RouteStop;
  destination: string;
  language?: Language;
  message?: string;
  onSelectTrain: (t: PlannedTrain) => void;
  onStartTrip: (t: PlannedTrain) => void;
  onOpenStationModal?: () => void;
}

/**
 * Recommendation rule (shown to the user):
 * take the earliest-arriving train unless another train leaving soon is at least
 * 15 points emptier and arrives no more than 8 minutes later.
 */
export function recommendTrain(trains: PlannedTrain[]): { train: PlannedTrain; reason: string; vs?: PlannedTrain } | null {
  if (!trains.length) return null;
  const fastest = [...trains].sort((a, b) => a.arriveMinute - b.arriveMinute)[0];
  const quieter = trains
    .filter(t => t.arriveMinute - fastest.arriveMinute <= 8 && fastest.capacityPercentage - t.capacityPercentage >= 15)
    .sort((a, b) => a.capacityPercentage - b.capacityPercentage)[0];
  if (quieter) {
    return {
      train: quieter, vs: fastest,
      reason: `It is predicted to be ${fastest.capacityPercentage - quieter.capacityPercentage} points emptier than ${fastest.routeNumber} (${quieter.capacityPercentage}% vs ${fastest.capacityPercentage}%) and arrives only ${quieter.arriveMinute - fastest.arriveMinute} min later.`,
    };
  }
  const next = trains.filter(t => t.id !== fastest.id).sort((a, b) => a.arriveMinute - b.arriveMinute)[0];
  if (!next) return { train: fastest, reason: 'It is the only train in the next hour.' };
  const loadDiff = next.capacityPercentage - fastest.capacityPercentage;
  return {
    train: fastest, vs: next,
    reason: `It arrives first (${formatClock(fastest.arriveMinute)}). The next option, ${next.routeNumber}, arrives ${next.arriveMinute - fastest.arriveMinute} min later and is predicted ${
      Math.abs(loadDiff) < 5 ? 'about as crowded' : loadDiff > 0 ? `${loadDiff} points more crowded` : `only ${-loadDiff} points emptier`}, which is not worth the wait.`,
  };
}

const PRESET_QUESTIONS = [
  { id: 'seat', en: 'Will I get a seat?', ta: 'எனக்கு இருக்கை கிடைக்குமா?' },
  { id: 'wait', en: 'Is it worth waiting for the next train?', ta: 'அடுத்த ரயிலுக்காக காத்திருக்கலாமா?' },
  { id: 'coach', en: 'Which coach should I stand at?', ta: 'எந்தப் பெட்டிக்கு அருகில் நிற்க வேண்டும்?' },
  { id: 'fare', en: 'How much will it cost?', ta: 'கட்டணம் எவ்வளவு?' },
];

function presetAnswer(id: string, rec: PlannedTrain, trains: PlannedTrain[]): string {
  const later = trains.filter(t => t.departMinute > rec.departMinute).sort((a, b) => a.capacityPercentage - b.capacityPercentage)[0];
  switch (id) {
    case 'seat':
      return rec.seatsAvailable > 10
        ? `Probably. About ${rec.seatsAvailable} seats are estimated free on ${rec.routeNumber} when it reaches ${stationShort(rec.boardStationId)}.`
        : rec.seatsAvailable > 0
        ? `Maybe. Only about ${rec.seatsAvailable} seats are estimated free on ${rec.routeNumber}; try ${coachAdvice(rec.coachLoads).text.split(':')[0]}.`
        : `Unlikely. ${rec.routeNumber} is estimated at ${rec.capacityPercentage}% load, so expect to stand.${later && later.seatsAvailable > 0 ? ` ${later.routeNumber} at ${formatClock(later.departMinute)} has about ${later.seatsAvailable} free seats.` : ''}`;
    case 'wait':
      if (!later) return `No. ${rec.routeNumber} is the last useful train in this window.`;
      return later.capacityPercentage <= rec.capacityPercentage - 15
        ? `Maybe. ${later.routeNumber} at ${formatClock(later.departMinute)} is predicted ${rec.capacityPercentage - later.capacityPercentage} points emptier and arrives at ${formatClock(later.arriveMinute)} (${later.arriveMinute - rec.arriveMinute} min later).`
        : `No. The least crowded later train (${later.routeNumber}) is predicted at ${later.capacityPercentage}% vs ${rec.capacityPercentage}% now, so waiting will not help much.`;
    case 'coach':
      return `${coachAdvice(rec.coachLoads).text}. Coach loads are estimated at ${rec.coachLoads.join('%, ')}% from front to rear. Coach 1 is reserved for women.`;
    case 'fare':
      return `₹${rec.tokenFare} for a token, or ₹${rec.cardFare} with a Singara Chennai card or QR ticket (20% off). Fares are from the official CMRL fare chart.`;
    default:
      return '';
  }
}

export const SmartCoach: React.FC<SmartCoachProps> = ({
  plan, selectedTrain, currentStop, destination, language = 'en', message, onSelectTrain, onStartTrip, onOpenStationModal,
}) => {
  const isTa = language === 'ta';
  const clock = useClock();
  const dest = resolveStation(destination);
  const rec = useMemo(() => recommendTrain(plan.trains), [plan.trains]);
  const focus = selectedTrain ?? rec?.train ?? null;

  const [answers, setAnswers] = useState<{ q: string; a: string; source: string }[]>([]);
  const [question, setQuestion] = useState('');
  const [aiAvailable, setAiAvailable] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    fetch('/api/coach/status').then(r => (r.ok ? r.json() : null)).then(d => setAiAvailable(Boolean(d?.available))).catch(() => setAiAvailable(false));
  }, []);
  useEffect(() => setAnswers([]), [currentStop.id, destination]);

  if (!rec || !focus) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-3 pb-24">
        <Flag className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-lg font-black text-slate-900">{isTa ? 'பயணம் இல்லை' : 'No trip to show'}</h2>
        <p className="text-sm text-slate-500">
          {message || (plan.status === 'closed'
            ? (isTa ? 'மெட்ரோ 05:00 - 23:00 வரை இயங்கும். வேறு நேரத்தைத் தேர்ந்தெடுக்கவும்.' : 'The metro runs 05:00 - 23:00. Pick a time within service hours on the Plan tab.')
            : (isTa ? 'திட்டமிடு பக்கத்தில் ஒரு பயணத்தைத் தேர்ந்தெடுக்கவும்.' : 'Choose a trip on the Plan tab.'))}
        </p>
      </div>
    );
  }

  const context = {
    now: clock.timeLabel, day: clock.dayName, from: currentStop.short, to: dest?.short,
    recommended: rec.train.routeNumber,
    trains: plan.trains.map(t => ({
      run: t.routeNumber, towards: t.terminusName, leaves: formatClock(t.departMinute), arrives: formatClock(t.arriveMinute),
      predictedLoadPct: t.capacityPercentage, crowd: t.crowdLevel, boardingChancePct: t.boardingProbability,
      estFreeSeats: t.seatsAvailable, coachLoadsPct: t.coachLoads, changeAt: t.transferAt ? stationShort(t.transferAt) : null,
      tokenFare: t.tokenFare, cardFare: t.cardFare,
    })),
  };

  const ask = async (q: string, presetId?: string) => {
    if (presetId) {
      setAnswers(a => [{ q, a: presetAnswer(presetId, focus, plan.trains), source: isTa ? 'பயணத் திட்டத்திலிருந்து' : 'from your trip plan' }, ...a]);
      return;
    }
    if (!q.trim()) return;
    setAsking(true);
    try {
      const res = await fetch('/api/coach/advise', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, context }),
      });
      const data = await res.json().catch(() => ({}));
      setAnswers(a => [{ q, a: res.ok ? data.answer : (data.error || 'The assistant is unavailable.'), source: res.ok ? 'Gemini, using your trip plan' : 'error' }, ...a]);
      setQuestion('');
    } finally {
      setAsking(false);
    }
  };

  const steps: { icon: React.ReactNode; text: string }[] = [
    { icon: <MapPin className="w-4 h-4" />, text: isTa
      ? `${stationShort(focus.boardStationId)} இல் ${focus.terminusName} நோக்கிச் செல்லும் நடைமேடைக்குச் செல்லவும்`
      : `At ${stationShort(focus.boardStationId)}, go to the platform for trains towards ${focus.terminusName}` },
    { icon: <Armchair className="w-4 h-4" />, text: coachAdvice(focus.coachLoads, language).text },
    { icon: <TrainFront className="w-4 h-4" />, text: isTa
      ? `${formatClock(focus.departMinute)} க்கு ${focus.routeNumber} இல் ஏறவும்`
      : `Board ${focus.routeNumber} at ${formatClock(focus.departMinute)}` },
  ];
  if (focus.secondLeg && focus.transferAt) {
    steps.push({ icon: <Repeat className="w-4 h-4" />, text: isTa
      ? `${stationShort(focus.transferAt)} இல் இறங்கி, ${formatClock(focus.secondLeg.depart)} க்கு ${focus.secondLeg.towards} நோக்கிய ${focus.secondLeg.runNumber} இல் மாறவும்`
      : `Change at ${stationShort(focus.transferAt)}: take ${focus.secondLeg.runNumber} towards ${focus.secondLeg.towards} at ${formatClock(focus.secondLeg.depart)} (${focus.transferWaitMinutes} min to walk and wait)` });
  }
  steps.push({ icon: <CreditCard className="w-4 h-4" />, text: isTa
    ? `கட்டணம் ₹${focus.tokenFare} (கார்டு/QR உடன் ₹${focus.cardFare})`
    : `Fare ₹${focus.tokenFare} token, ₹${focus.cardFare} with Singara Chennai card or QR` });
  steps.push({ icon: <Flag className="w-4 h-4" />, text: isTa
    ? `${formatClock(focus.arriveMinute)} க்கு ${dest?.short} சேருவீர்கள்`
    : `Arrive at ${dest?.short} at ${formatClock(focus.arriveMinute)}` });

  const wait = focus.departMinute - clock.minute;

  return (
    <div className="space-y-6 pb-24">
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-xs space-y-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest">{isTa ? 'எனது பயணம்' : 'My trip'}</span>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {currentStop.short} → {dest?.short}
            </h1>
            <p className="text-xs text-slate-500">{clock.dayName} · {clock.timeLabel}{clock.isLive ? (isTa ? ' (இப்போது)' : ' (now)') : ''}</p>
          </div>
          {onOpenStationModal && (
            <button type="button" onClick={onOpenStationModal} className="text-xs font-bold text-[#0066B2] hover:underline cursor-pointer">
              {isTa ? 'நிலையத்தை மாற்று' : 'Change station'}
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-blue-50 to-white border border-blue-200 p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-black text-[#0066B2] uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            {focus.id === rec.train.id ? (isTa ? 'பரிந்துரை' : 'Recommended') : (isTa ? 'நீங்கள் தேர்ந்தெடுத்தது' : 'Your choice')}
          </div>
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                {focus.routeNumber} <span className="text-slate-500 font-bold text-base">{isTa ? 'நோக்கி' : 'towards'} {focus.terminusName}</span>
              </h2>
              <p className="text-sm text-slate-600 font-medium">
                {isTa ? 'புறப்படும்' : 'Leaves'} <strong>{formatClock(focus.departMinute)}</strong> · {isTa ? 'சேரும்' : 'arrives'} <strong>{formatClock(focus.arriveMinute)}</strong>
              </p>
            </div>
            <div className="text-right">
              <div className="text-3xl font-black font-mono text-[#0066B2]">{Math.max(0, wait)}<span className="text-base"> min</span></div>
              <div className="text-[10px] font-bold text-slate-400 uppercase">{isTa ? 'புறப்பட' : 'until departure'}</div>
            </div>
          </div>
          {focus.id === rec.train.id && <p className="text-sm text-slate-700"><strong>{isTa ? 'ஏன்: ' : 'Why: '}</strong>{rec.reason}</p>}
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <span className={`w-2.5 h-2.5 rounded-full ${crowdDotClass(focus.crowdLevel)}`} />
            {getCrowdAccessibleLabel(focus.crowdLevel, language)} · ~{focus.capacityPercentage}% · {isTa ? 'ஏறும் வாய்ப்பு' : 'boarding chance'} {focus.boardingProbability}%
          </div>
        </div>

        <ol className="space-y-2.5">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-3 text-sm text-slate-700">
              <span className="w-7 h-7 rounded-full bg-slate-100 text-[#0066B2] flex items-center justify-center shrink-0">{s.icon}</span>
              <span className="pt-1">{s.text}</span>
            </li>
          ))}
        </ol>

        <button type="button" onClick={() => onStartTrip(focus)}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#0066B2] to-[#004b85] text-white font-black text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer">
          <TrainFront className="w-4 h-4" />{isTa ? 'பயணத்தைத் தொடங்கு' : 'Start this trip'}<ArrowRight className="w-4 h-4" />
        </button>
      </section>

      {/* Coach loads */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs">
        <h3 className="text-base font-black text-slate-900 flex items-center gap-2"><Users className="w-4 h-4 text-[#0066B2]" />{isTa ? 'பெட்டி வாரியான நெரிசல்' : 'Where to stand'}</h3>
        <p className="text-xs text-slate-500 mb-4">
          {isTa ? `${focus.routeNumber} இன் மதிப்பிடப்பட்ட பெட்டி நெரிசல் (பயண திசையில் முன்னிருந்து பின்).` : `Estimated load in each coach of ${focus.routeNumber}, front to rear in the direction of travel. Middle coaches fill first because most stairs and escalators lead there.`}
        </p>
        <div className="grid grid-cols-4 gap-2">
          {focus.coachLoads.map((load, i) => {
            const best = coachAdvice(focus.coachLoads).index === i;
            return (
              <div key={i} className={`rounded-2xl border p-3 text-center ${best ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>
                <div className="text-[10px] font-bold text-slate-500">{isTa ? `பெட்டி ${i + 1}` : `Coach ${i + 1}`}</div>
                <div className="h-16 bg-white rounded-lg mt-2 flex items-end overflow-hidden border border-slate-200">
                  <div className={`w-full ${load < 40 ? 'bg-emerald-400' : load < 70 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ height: `${load}%` }} />
                </div>
                <div className="text-sm font-black font-mono text-slate-900 mt-1">{load}%</div>
                <div className="text-[9px] text-slate-500 font-semibold">{i === 0 ? (isTa ? 'பெண்கள்' : 'Women only') : best ? (isTa ? 'சிறந்தது' : 'Best') : ''}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Compare trains */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs">
        <h3 className="text-base font-black text-slate-900 flex items-center gap-2"><Clock className="w-4 h-4 text-[#0066B2]" />{isTa ? 'அடுத்த ரயில்களை ஒப்பிடு' : 'Compare the next trains'}</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-2">{isTa ? 'ரயில்' : 'Train'}</th>
                <th className="py-2 pr-2">{isTa ? 'புறப்படும்' : 'Leaves'}</th>
                <th className="py-2 pr-2">{isTa ? 'சேரும்' : 'Arrives'}</th>
                <th className="py-2 pr-2">{isTa ? 'நெரிசல்' : 'Crowd'}</th>
                <th className="py-2">{isTa ? 'இருக்கை' : 'Seats'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plan.trains.map(t => (
                <tr key={t.id} onClick={() => onSelectTrain(t)} className={`cursor-pointer ${t.id === focus.id ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
                  <td className="py-2 pr-2 font-mono font-bold text-slate-900">{t.routeNumber}{t.transfers ? <span className="text-slate-400 font-sans"> +1</span> : ''}{t.id === rec.train.id ? ' ★' : ''}</td>
                  <td className="py-2 pr-2 font-mono">{formatClock(t.departMinute)}</td>
                  <td className="py-2 pr-2 font-mono">{formatClock(t.arriveMinute)}</td>
                  <td className="py-2 pr-2"><span className="inline-flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${crowdDotClass(t.crowdLevel)}`} />{t.capacityPercentage}%</span></td>
                  <td className="py-2 font-mono">~{t.seatsAvailable}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-400 mt-2">{isTa ? '★ பரிந்துரை. +1 = ஒரு மாற்றம்.' : '★ recommended · +1 means one change of train · tap a row to select it'}</p>
      </section>

      {/* Ask */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-3">
        <h3 className="text-base font-black text-slate-900 flex items-center gap-2"><MessageSquare className="w-4 h-4 text-[#0066B2]" />{isTa ? 'கேள்வி கேளுங்கள்' : 'Ask about this trip'}</h3>
        <div className="flex flex-wrap gap-2">
          {PRESET_QUESTIONS.map(p => (
            <button key={p.id} type="button" onClick={() => ask(isTa ? p.ta : p.en, p.id)}
              className="px-3 py-1.5 rounded-full border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-xs font-semibold text-slate-700 cursor-pointer">
              {isTa ? p.ta : p.en}
            </button>
          ))}
        </div>
        {aiAvailable && (
          <form onSubmit={e => { e.preventDefault(); ask(question); }} className="flex gap-2">
            <input value={question} onChange={e => setQuestion(e.target.value)} maxLength={500}
              placeholder={isTa ? 'உங்கள் கேள்வி...' : 'Your own question...'} aria-label="Your question"
              className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            <button type="submit" disabled={asking || !question.trim()} className="px-3 rounded-xl bg-[#0066B2] text-white disabled:opacity-50 cursor-pointer" aria-label="Ask">
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
        <div className="space-y-2">
          {answers.map((x, i) => (
            <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm">
              <div className="font-bold text-slate-900">{x.q}</div>
              <div className="text-slate-700 mt-1">{x.a}</div>
              <div className="text-[10px] text-slate-400 mt-1">{x.source}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
