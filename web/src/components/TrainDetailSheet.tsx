import React, { useEffect, useMemo, useState } from 'react';
import { X, MapPin, Armchair, TrainFront, Repeat, CreditCard, Flag, Send, ChevronDown, Sliders } from 'lucide-react';
import { Language } from '../types';
import { TripPlan, PlannedTrain, coachAdvice, recommendTrain } from '../utils/journeyEngine';
import { formatClock, stationShort, resolveStation } from '../utils/network';
import { getCrowdAccessibleLabel } from '../utils/translations';
import { crowdDotClass } from './HomeDashboard';
import { useClock } from '../clock';

interface TrainDetailSheetProps {
  plan: TripPlan;
  train: PlannedTrain;
  destination: string;
  language?: Language;
  onClose: () => void;
  onStartTrip: (t: PlannedTrain) => void;
}

/** Same curve as estimateTrainLoad in network.ts. */
const boardingChance = (load: number) => Math.round(Math.max(30, Math.min(99, 99 / (1 + Math.exp((load - 100) / 6)))));

const QUESTIONS = [
  { id: 'seat', en: 'Will I get a seat?', ta: 'இருக்கை கிடைக்குமா?' },
  { id: 'wait', en: 'Should I wait for the next train?', ta: 'அடுத்த ரயிலுக்காக காத்திருக்கலாமா?' },
  { id: 'coach', en: 'Which coach?', ta: 'எந்தப் பெட்டி?' },
  { id: 'fare', en: 'How much?', ta: 'கட்டணம் எவ்வளவு?' },
];

function answer(id: string, t: PlannedTrain, trains: PlannedTrain[]): string {
  const later = trains.filter(x => x.departMinute > t.departMinute).sort((a, b) => a.capacityPercentage - b.capacityPercentage)[0];
  switch (id) {
    case 'seat':
      return t.seatsAvailable > 10
        ? `Probably. About ${t.seatsAvailable} seats are estimated free on ${t.routeNumber} when it reaches ${stationShort(t.boardStationId)}.`
        : t.seatsAvailable > 0
        ? `Maybe. Only about ${t.seatsAvailable} seats are estimated free; ${coachAdvice(t.coachLoads).text.split(':')[0]} is your best bet.`
        : `Unlikely. ${t.routeNumber} is estimated at ${t.capacityPercentage}% load, so expect to stand.${later && later.seatsAvailable > 0 ? ` ${later.routeNumber} at ${formatClock(later.departMinute)} has about ${later.seatsAvailable} free seats.` : ''}`;
    case 'wait':
      if (!later) return `No. ${t.routeNumber} is the last useful train in this window.`;
      return later.capacityPercentage <= t.capacityPercentage - 15
        ? `Maybe. ${later.routeNumber} at ${formatClock(later.departMinute)} is predicted ${t.capacityPercentage - later.capacityPercentage} points emptier and arrives at ${formatClock(later.arriveMinute)} (${later.arriveMinute - t.arriveMinute} min later).`
        : `No. The emptiest later train (${later.routeNumber}) is predicted at ${later.capacityPercentage}% vs ${t.capacityPercentage}% for this one.`;
    case 'coach':
      return `${coachAdvice(t.coachLoads).text}. Estimated coach loads, front to rear: ${t.coachLoads.join('%, ')}%. Coach 1 is reserved for women.`;
    case 'fare':
      return `₹${t.tokenFare} with a token, or ₹${t.cardFare} with a Singara Chennai card or QR ticket (20% off). From the official CMRL fare chart.`;
    default:
      return '';
  }
}

/** Everything about one train: steps, where to stand, how the estimate is built, quick answers. */
export const TrainDetailSheet: React.FC<TrainDetailSheetProps> = ({ plan, train, destination, language = 'en', onClose, onStartTrip }) => {
  const isTa = language === 'ta';
  const tr = (en: string, ta: string) => (isTa ? ta : en);
  const clock = useClock();
  const dest = resolveStation(destination);
  const rec = useMemo(() => recommendTrain(plan.trains), [plan.trains]);
  const isRec = rec?.train.id === train.id;
  const best = coachAdvice(train.coachLoads, language);

  const [answers, setAnswers] = useState<{ q: string; a: string; source: string }[]>([]);
  const [question, setQuestion] = useState('');
  const [aiAvailable, setAiAvailable] = useState(false);
  const [asking, setAsking] = useState(false);
  const [platform, setPlatform] = useState(train.platformLoadPct);

  useEffect(() => {
    fetch('/api/coach/status').then(r => (r.ok ? r.json() : null)).then(d => setAiAvailable(Boolean(d?.available))).catch(() => setAiAvailable(false));
  }, []);
  useEffect(() => { setAnswers([]); setPlatform(train.platformLoadPct); }, [train.id, train.platformLoadPct]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // What-if: train-flow multiplier applied on top of the platform forecast (first leg)
  const firstLegLoad = Math.round((train.coachLoads[1] + train.coachLoads[2]) / 2 / 1.1);
  const multiplier = train.platformLoadPct > 0 ? firstLegLoad / train.platformLoadPct : 1;
  const whatIfLoad = Math.round(Math.min(100, Math.max(5, platform * multiplier)));

  const ask = async (q: string, presetId?: string) => {
    if (presetId) {
      setAnswers(a => [{ q, a: answer(presetId, train, plan.trains), source: tr('From your trip plan', 'உங்கள் பயணத் திட்டத்திலிருந்து') }, ...a]);
      return;
    }
    if (!q.trim()) return;
    setAsking(true);
    try {
      const context = {
        now: clock.timeLabel, day: clock.dayName, from: stationShort(train.boardStationId), to: dest?.short, chosenTrain: train.routeNumber,
        trains: plan.trains.map(t => ({
          run: t.routeNumber, towards: t.terminusName, leaves: formatClock(t.departMinute), arrives: formatClock(t.arriveMinute),
          predictedLoadPct: t.capacityPercentage, crowd: t.crowdLevel, boardingChancePct: t.boardingProbability, estFreeSeats: t.seatsAvailable,
          coachLoadsPct: t.coachLoads, changeAt: t.transferAt ? stationShort(t.transferAt) : null, tokenFare: t.tokenFare, cardFare: t.cardFare,
        })),
      };
      const res = await fetch('/api/coach/advise', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, context }) });
      const data = await res.json().catch(() => ({}));
      setAnswers(a => [{ q, a: res.ok ? data.answer : (data.error || 'The assistant is unavailable.'), source: res.ok ? 'Gemini, using your trip plan' : 'Error' }, ...a]);
      setQuestion('');
    } finally {
      setAsking(false);
    }
  };

  const steps: { icon: React.ReactNode; text: string }[] = [
    { icon: <MapPin className="w-4 h-4" />, text: tr(`At ${stationShort(train.boardStationId)}, go to the platform for trains towards ${train.terminusName}`, `${stationShort(train.boardStationId)} இல் ${train.terminusName} நோக்கிய நடைமேடைக்குச் செல்லவும்`) },
    { icon: <Armchair className="w-4 h-4" />, text: best.text },
    { icon: <TrainFront className="w-4 h-4" />, text: tr(`Board ${train.routeNumber} at ${formatClock(train.departMinute)}`, `${formatClock(train.departMinute)} க்கு ${train.routeNumber} இல் ஏறவும்`) },
  ];
  if (train.secondLeg && train.transferAt) {
    steps.push({ icon: <Repeat className="w-4 h-4" />, text: tr(
      `Change at ${stationShort(train.transferAt)}: ${train.secondLeg.runNumber} towards ${train.secondLeg.towards} at ${formatClock(train.secondLeg.depart)} (${train.transferWaitMinutes} min to walk and wait)`,
      `${stationShort(train.transferAt)} இல் ${formatClock(train.secondLeg.depart)} க்கு ${train.secondLeg.towards} நோக்கிய ${train.secondLeg.runNumber} க்கு மாறவும்`) });
  }
  steps.push({ icon: <CreditCard className="w-4 h-4" />, text: tr(`Fare ₹${train.tokenFare} token, ₹${train.cardFare} with Singara Chennai card or QR`, `கட்டணம் ₹${train.tokenFare} (கார்டு/QR ₹${train.cardFare})`) });
  steps.push({ icon: <Flag className="w-4 h-4" />, text: tr(`Arrive at ${dest?.short} at ${formatClock(train.arriveMinute)}`, `${formatClock(train.arriveMinute)} க்கு ${dest?.short} சேருவீர்கள்`) });

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={onClose}>
      <div className="animate-fade-up bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <header className="sticky top-0 bg-white/95 backdrop-blur px-5 pt-4 pb-3 border-b border-slate-100 flex items-start gap-3 z-10">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-slate-600">{isRec ? tr('Recommended', 'பரிந்துரை') : tr('Alternative', 'மாற்று')}</p>
            <h2 id="sheet-title" className="text-lg font-extrabold text-slate-900 leading-tight">
              {train.routeNumber} <span className="font-semibold text-slate-600 text-base">{tr('towards', 'நோக்கி')} {train.terminusName}</span>
            </h2>
            <p className="text-sm text-slate-700 font-mono">{formatClock(train.departMinute)} → {formatClock(train.arriveMinute)} · {train.arriveMinute - train.departMinute} min</p>
          </div>
          <button type="button" onClick={onClose} aria-label={tr('Close', 'மூடு')} className="w-11 h-11 shrink-0 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="p-5 space-y-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <span className={`w-3 h-3 rounded-full ${crowdDotClass(train.crowdLevel)}`} aria-hidden />
            {getCrowdAccessibleLabel(train.crowdLevel, language)} · ~{train.capacityPercentage}% · {tr('boarding chance', 'ஏறும் வாய்ப்பு')} {train.boardingProbability}%
          </div>
          {isRec && rec && <p className="text-sm text-slate-700 -mt-3"><span className="font-bold">{tr('Why: ', 'ஏன்: ')}</span>{rec.reason}</p>}

          <section aria-labelledby="steps-h">
            <h3 id="steps-h" className="text-base font-extrabold text-slate-900 mb-2">{tr('Steps', 'படிகள்')}</h3>
            <ol className="space-y-2.5">
              {steps.map((s, i) => (
                <li key={i} className="flex items-start gap-3 text-sm text-slate-800">
                  <span className="w-8 h-8 rounded-full bg-blue-50 text-[#0066B2] flex items-center justify-center shrink-0" aria-hidden>{s.icon}</span>
                  <span className="pt-1.5">{s.text}</span>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="coach-h">
            <h3 id="coach-h" className="text-base font-extrabold text-slate-900">{tr('Where to stand', 'எங்கே நிற்பது')}</h3>
            <p className="text-sm text-slate-600 mb-3">{tr('Estimated load per coach, front to rear. Middle coaches fill first because most stairs lead there.', 'பெட்டி வாரியான மதிப்பிடப்பட்ட நெரிசல், முன்னிருந்து பின்.')}</p>
            <div className="grid grid-cols-4 gap-2">
              {train.coachLoads.map((load, i) => (
                <div key={i} className={`rounded-2xl border p-2 text-center ${best.index === i ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>
                  <div className="text-xs font-bold text-slate-700">{tr(`Coach ${i + 1}`, `பெட்டி ${i + 1}`)}</div>
                  <div className="h-14 bg-white rounded-lg mt-1.5 flex items-end overflow-hidden border border-slate-200" aria-hidden>
                    <div className={`w-full ${load < 40 ? 'bg-emerald-400' : load < 70 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ height: `${load}%` }} />
                  </div>
                  <div className="text-sm font-extrabold font-mono text-slate-900 mt-1">{load}%</div>
                  <div className="text-xs text-slate-700 font-semibold min-h-4">{i === 0 ? tr('Women', 'பெண்கள்') : best.index === i ? tr('Best', 'சிறந்தது') : ''}</div>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="ask-h" className="space-y-2">
            <h3 id="ask-h" className="text-base font-extrabold text-slate-900">{tr('Quick answers', 'விரைவு பதில்கள்')}</h3>
            <div className="flex flex-wrap gap-2">
              {QUESTIONS.map(q => (
                <button key={q.id} type="button" onClick={() => ask(isTa ? q.ta : q.en, q.id)}
                  className="min-h-11 px-3.5 rounded-full border border-slate-300 bg-white hover:bg-blue-50 text-sm font-semibold text-slate-800 cursor-pointer">
                  {isTa ? q.ta : q.en}
                </button>
              ))}
            </div>
            {aiAvailable && (
              <form onSubmit={e => { e.preventDefault(); ask(question); }} className="flex gap-2">
                <input value={question} onChange={e => setQuestion(e.target.value)} maxLength={500}
                  placeholder={tr('Ask your own question…', 'உங்கள் கேள்வி…')} aria-label={tr('Your question', 'உங்கள் கேள்வி')}
                  className="flex-1 min-h-11 bg-slate-50 border border-slate-300 rounded-xl px-3 text-sm focus:outline-none focus:border-blue-600" />
                <button type="submit" disabled={asking || !question.trim()} aria-label={tr('Ask', 'கேள்')}
                  className="w-11 h-11 rounded-xl bg-[#0066B2] text-white flex items-center justify-center disabled:opacity-40 cursor-pointer">
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
            <div className="space-y-2" aria-live="polite">
              {answers.map((x, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm">
                  <div className="font-bold text-slate-900">{x.q}</div>
                  <div className="text-slate-800 mt-1">{x.a}</div>
                  <div className="text-xs text-slate-600 mt-1">{x.source}</div>
                </div>
              ))}
            </div>
          </section>

          <details className="group rounded-2xl border border-slate-200">
            <summary className="min-h-12 px-4 flex items-center justify-between cursor-pointer text-sm font-bold text-slate-900 list-none">
              {tr('How is this estimated?', 'இது எப்படி மதிப்பிடப்படுகிறது?')}
              <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="px-4 pb-4 space-y-3">
              <ol className="space-y-2 text-sm">
                {train.factors.map((f, i) => (
                  <li key={i} className="p-3 rounded-xl bg-slate-50 flex items-start justify-between gap-3">
                    <span>
                      <span className="block font-bold text-slate-900">{f.label}</span>
                      <span className="block text-slate-700">{f.detail}</span>
                    </span>
                    <span className={`font-mono font-bold shrink-0 ${i === 0 ? 'text-slate-900' : f.points < 0 ? 'text-emerald-700' : f.points > 0 ? 'text-rose-700' : 'text-slate-700'}`}>
                      {i === 0 ? `${f.points}%` : `${f.points > 0 ? '+' : ''}${f.points}%`}
                    </span>
                  </li>
                ))}
                <li className="p-3 rounded-xl bg-blue-50 flex items-center justify-between gap-3">
                  <span className="font-bold text-slate-900">{tr('Train load', 'ரயில் நெரிசல்')}{train.transfers ? tr(' (busiest leg)', '') : ''}</span>
                  <span className="font-mono font-extrabold text-[#0066B2]">{train.capacityPercentage}% → {train.boardingProbability}% {tr('boarding', 'ஏறும் வாய்ப்பு')}</span>
                </li>
              </ol>
              <p className="text-sm text-slate-700">
                {tr('The platform forecast comes from the crowd model. The other adjustments are fixed, documented rules. Boarding chance is the chance of getting on this train rather than the next; it drops quickly above ~90% load.',
                  'நடைமேடை கணிப்பு மாதிரியிலிருந்து வருகிறது; மற்றவை நிலையான விதிகள்.')}
              </p>
              <div className="pt-1">
                <label htmlFor="whatif" className="text-sm font-bold text-slate-900 flex items-center gap-2"><Sliders className="w-4 h-4 text-[#0066B2]" aria-hidden />{tr('What if the platform is busier?', 'நடைமேடை அதிக நெரிசலாக இருந்தால்?')}</label>
                <input id="whatif" type="range" min={5} max={100} value={platform} onChange={e => setPlatform(Number(e.target.value))} className="w-full h-11 accent-[#0066B2]" />
                <p className="text-sm text-slate-800">
                  {tr('Platform', 'நடைமேடை')} <strong className="font-mono">{platform}%</strong>{platform !== train.platformLoadPct ? ` (${tr('predicted', 'கணிப்பு')} ${train.platformLoadPct}%)` : ''} → {tr('train', 'ரயில்')} <strong className="font-mono">~{whatIfLoad}%</strong>, {tr('boarding chance', 'ஏறும் வாய்ப்பு')} <strong className="font-mono">{boardingChance(whatIfLoad)}%</strong>
                </p>
              </div>
            </div>
          </details>
        </div>

        <div className="sticky bottom-0 bg-white/95 backdrop-blur p-4 border-t border-slate-100">
          <button type="button" onClick={() => onStartTrip(train)}
            className="w-full min-h-12 rounded-2xl bg-[#0066B2] hover:bg-[#00589a] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer">
            <TrainFront className="w-4 h-4" aria-hidden />{tr('Start this trip', 'இந்தப் பயணத்தைத் தொடங்கு')}
          </button>
        </div>
      </div>
    </div>
  );
};
