import React, { useEffect, useMemo, useState } from 'react';
import { X, DoorOpen, MapPin, Armchair, TrainFront, Repeat, CreditCard, Flag, Send, ChevronDown, Sliders, Bus } from 'lucide-react';
import { Language } from '../types';
import { TripPlan, PlannedTrain, coachAdvice, recommendTrain } from '../utils/journeyEngine';
import { formatClock, stationShort, resolveStation } from '../utils/network';
import { getCrowdAccessibleLabel } from '../utils/translations';
import { crowdDotClass } from './HomeDashboard';
import { platformText } from '../utils/stationPlatforms';
import { busesAfterArrival } from '../utils/busConnections';
import { useClock } from '../clock';
import { lineName } from '../utils/lineStyle';

interface TrainDetailSheetProps {
  plan: TripPlan;
  train: PlannedTrain;
  destination: string;
  language?: Language;
  onClose: () => void;
  onStartTrip: (t: PlannedTrain) => void;
  onOpenGuide?: (stationId: string, mode: 'board' | 'exit', platforms?: number[], atMinute?: number) => void;
}

/** Same curve as estimateTrainLoad in network.ts. */
const boardingChance = (load: number) => Math.round(Math.max(30, Math.min(99, 99 / (1 + Math.exp((load - 100) / 6)))));

const QUESTIONS = [
  { id: 'seat', en: 'Will I get a seat?', ta: 'இருக்கை கிடைக்குமா?' },
  { id: 'wait', en: 'Should I wait for the next train?', ta: 'அடுத்த ரயிலுக்காக காத்திருக்கலாமா?' },
  { id: 'coach', en: 'Which coach?', ta: 'எந்தப் பெட்டி?' },
  { id: 'fare', en: 'How much?', ta: 'கட்டணம் எவ்வளவு?' },
];

function answer(id: string, t: PlannedTrain, trains: PlannedTrain[], lang: Language): string {
  const ta = lang === 'ta';
  const later = trains.filter(x => x.departMinute > t.departMinute).sort((a, b) => a.capacityPercentage - b.capacityPercentage)[0];
  const coach = coachAdvice(t.coachLoads, lang).text.split(/[:-]/)[0].trim();
  switch (id) {
    case 'seat':
      if (t.seatsAvailable > 10) {
        return ta
          ? `பெரும்பாலும் கிடைக்கும். ${stationShort(t.boardStationId)} இல் ${t.routeNumber} இல் சுமார் ${t.seatsAvailable} இருக்கைகள் காலியாக இருக்கும் என மதிப்பீடு.`
          : `Probably. About ${t.seatsAvailable} seats are estimated free on ${t.routeNumber} when it reaches ${stationShort(t.boardStationId)}.`;
      }
      if (t.seatsAvailable > 0) {
        return ta
          ? `ஒருவேளை. சுமார் ${t.seatsAvailable} இருக்கைகள் மட்டுமே காலி; ${coach} உங்களுக்குச் சிறந்தது.`
          : `Maybe. Only about ${t.seatsAvailable} seats are estimated free; ${coach} is your best bet.`;
      }
      return ta
        ? `வாய்ப்பு குறைவு. ${t.routeNumber} சுமார் ${t.capacityPercentage}% நெரிசல்; நின்று பயணிக்க வேண்டியிருக்கும்.${later && later.seatsAvailable > 0 ? ` ${formatClock(later.departMinute)} க்கு வரும் ${later.routeNumber} இல் சுமார் ${later.seatsAvailable} இருக்கைகள் காலி.` : ''}`
        : `Unlikely. ${t.routeNumber} is estimated at ${t.capacityPercentage}% load, so expect to stand.${later && later.seatsAvailable > 0 ? ` ${later.routeNumber} at ${formatClock(later.departMinute)} has about ${later.seatsAvailable} free seats.` : ''}`;
    case 'wait':
      if (!later) return ta ? `வேண்டாம். இந்த நேரத்தில் ${t.routeNumber} தான் கடைசி பயனுள்ள ரயில்.` : `No. ${t.routeNumber} is the last useful train in this window.`;
      if (later.capacityPercentage <= t.capacityPercentage - 15) {
        return ta
          ? `ஒருவேளை. ${formatClock(later.departMinute)} க்கு வரும் ${later.routeNumber} ${t.capacityPercentage - later.capacityPercentage} புள்ளிகள் குறைவான நெரிசல்; ${formatClock(later.arriveMinute)} க்குச் சேரும் (${later.arriveMinute - t.arriveMinute} நிமிடம் தாமதம்).`
          : `Maybe. ${later.routeNumber} at ${formatClock(later.departMinute)} is predicted ${t.capacityPercentage - later.capacityPercentage} points emptier and arrives at ${formatClock(later.arriveMinute)} (${later.arriveMinute - t.arriveMinute} min later).`;
      }
      return ta
        ? `வேண்டாம். அடுத்த குறைந்த நெரிசல் ரயில் (${later.routeNumber}) ${later.capacityPercentage}%, இது ${t.capacityPercentage}%.`
        : `No. The emptiest later train (${later.routeNumber}) is predicted at ${later.capacityPercentage}% vs ${t.capacityPercentage}% for this one.`;
    case 'coach':
      return ta
        ? `${coachAdvice(t.coachLoads, lang).text}. முன்னிருந்து பின் பெட்டி நெரிசல்: ${t.coachLoads.join('%, ')}%. பெட்டி 1 பெண்களுக்கு மட்டும்.`
        : `${coachAdvice(t.coachLoads).text}. Estimated coach loads, front to rear: ${t.coachLoads.join('%, ')}%. Coach 1 is reserved for women.`;
    case 'fare':
      return ta
        ? `டோக்கன் ₹${t.tokenFare}, சிங்கார சென்னை கார்டு அல்லது QR டிக்கெட் ₹${t.cardFare} (20% தள்ளுபடி). CMRL அதிகாரப்பூர்வ கட்டண அட்டவணையிலிருந்து.`
        : `₹${t.tokenFare} with a token, or ₹${t.cardFare} with a Singara Chennai card or QR ticket (20% off). From the official CMRL fare chart.`;
    default:
      return '';
  }
}

/** Everything about one train: steps, where to stand, how the estimate is built, quick answers. */
export const TrainDetailSheet: React.FC<TrainDetailSheetProps> = ({ plan, train, destination, language = 'en', onClose, onStartTrip, onOpenGuide }) => {
  const isTa = language === 'ta';
  const tr = (en: string, ta: string) => (isTa ? ta : en);
  const clock = useClock();
  const dest = resolveStation(destination);
  const rec = useMemo(() => recommendTrain(plan.trains, language), [plan.trains, language]);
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
      setAnswers(a => [{ q, a: answer(presetId, train, plan.trains, language), source: tr('From your trip plan', 'உங்கள் பயணத் திட்டத்திலிருந்து') }, ...a]);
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
          coachLoadsPct: t.coachLoads, changeAt: t.transferIds.length ? t.transferIds.map(stationShort).join(', ') : null, tokenFare: t.tokenFare, cardFare: t.cardFare,
        })),
      };
      const res = await fetch('/api/coach/advise', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, context }) });
      const data = await res.json().catch(() => ({}));
      setAnswers(a => [{ q, a: res.ok ? data.answer : (data.error || tr('The assistant is unavailable.', 'உதவியாளர் இப்போது கிடைக்கவில்லை.')), source: res.ok ? tr('Gemini, using your trip plan', 'Gemini, உங்கள் பயணத் திட்டத்துடன்') : tr('Error', 'பிழை') }, ...a]);
      setQuestion('');
    } finally {
      setAsking(false);
    }
  };

  const boardPf = platformText(train.boardPlatforms.map(n => ({ number: n, towards: '', line: train.lineColor ?? 'blue' })), language);
  const steps: { icon: React.ReactNode; text: string; action?: { label: string; run: () => void } }[] = [
    { icon: <MapPin className="w-4 h-4" />,
      text: boardPf
        ? tr(`At ${stationShort(train.boardStationId)}, go to ${boardPf} (towards ${train.terminusName})`, `${stationShort(train.boardStationId)} இல் ${boardPf} க்குச் செல்லவும் (${train.terminusName} நோக்கி)`)
        : tr(`At ${stationShort(train.boardStationId)}, go to the platform for trains towards ${train.terminusName}`, `${stationShort(train.boardStationId)} இல் ${train.terminusName} நோக்கிய நடைமேடைக்குச் செல்லவும்`),
      action: onOpenGuide ? { label: tr('Gates & platforms', 'வாயில்கள் & நடைமேடைகள்'), run: () => onOpenGuide(train.boardStationId, 'board', train.boardPlatforms) } : undefined },
    { icon: <Armchair className="w-4 h-4" />, text: best.text },
    { icon: <TrainFront className="w-4 h-4" />, text: tr(`Board ${train.routeNumber} at ${formatClock(train.departMinute)}`, `${formatClock(train.departMinute)} க்கு ${train.routeNumber} இல் ஏறவும்`) },
  ];
  train.laterLegs.forEach(leg => {
    const pf = leg.platforms.length ? platformText(leg.platforms.map(n => ({ number: n, towards: '', line: leg.line })), language) : null;
    steps.push({ icon: <Repeat className="w-4 h-4" />, text: tr(
      `Change at ${stationShort(leg.fromId)} to the ${lineName(leg.line, false)}: ${leg.runNumber} towards ${leg.towards} at ${formatClock(leg.depart)} (${leg.waitMinutes} min to walk and wait)`,
      `${stationShort(leg.fromId)} இல் ${lineName(leg.line, true)}க்கு மாறவும்: ${formatClock(leg.depart)} க்கு ${leg.towards} நோக்கிய ${leg.runNumber} (நடக்கவும் காத்திருக்கவும் ${leg.waitMinutes} நிமிடம்)`)
      + (pf ? ` · ${pf}` : ''),
      action: onOpenGuide ? { label: tr('Platforms here', 'இங்குள்ள நடைமேடைகள்'), run: () => onOpenGuide(leg.fromId, 'board', leg.platforms) } : undefined });
  });
  steps.push({ icon: <CreditCard className="w-4 h-4" />, text: tr(`Fare ₹${train.tokenFare} token, ₹${train.cardFare} with Singara Chennai card or QR`, `கட்டணம் ₹${train.tokenFare} (கார்டு/QR ₹${train.cardFare})`) });
  steps.push({ icon: <Flag className="w-4 h-4" />, text: tr(`Arrive at ${dest?.short} at ${formatClock(train.arriveMinute)}`, `${formatClock(train.arriveMinute)} க்கு ${dest?.short} சேருவீர்கள்`),
    action: onOpenGuide && dest ? { label: tr('Which exit?', 'எந்த வெளியேறும் வழி?'), run: () => onOpenGuide(dest.id, 'exit', undefined, train.arriveMinute) } : undefined });
  const feeders = dest ? busesAfterArrival(dest.id, train.arriveMinute) : [];
  if (feeders.length) {
    const list = feeders.slice(0, 3);
    steps.push({ icon: <Bus className="w-4 h-4" />, text: tr(
      `Onward feeder minibus: ${list.map(f => `${f.route.route} to ${f.route.to} at ${formatClock(f.depart)}`).join('; ')} (CMRL tentative timetable)`,
      `தொடர் சிற்றுந்து: ${list.map(f => `${formatClock(f.depart)} க்கு ${f.route.to} செல்லும் ${f.route.route}`).join('; ')} (CMRL தற்காலிக அட்டவணை)`),
      action: onOpenGuide && dest ? { label: tr('Buses here', 'இங்குள்ள பேருந்துகள்'), run: () => onOpenGuide(dest.id, 'exit', undefined, train.arriveMinute + 3) } : undefined });
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={onClose}>
      <div className="animate-fade-up bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <header className="sticky top-0 bg-white/95 backdrop-blur px-5 pt-4 pb-3 border-b border-slate-100 flex items-start gap-3 z-10">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-slate-600">{isRec ? tr('Recommended', 'பரிந்துரை') : tr('Alternative', 'மாற்று')}</p>
            <h2 id="sheet-title" className="text-lg font-extrabold text-slate-900 leading-tight">
              {train.routeNumber} <span className="font-semibold text-slate-600 text-base">{tr(`towards ${train.terminusName}`, `${train.terminusName} நோக்கி`)}</span>
            </h2>
            <p className="text-sm text-slate-700 font-mono">{formatClock(train.departMinute)} → {formatClock(train.arriveMinute)} · {train.arriveMinute - train.departMinute} {tr('min', 'நிமி')}</p>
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
                  <span className="pt-1.5 flex-1">
                    {s.text}
                    {s.action && (
                      <button type="button" onClick={s.action.run}
                        className="mt-1.5 flex min-h-11 px-3 rounded-xl border border-slate-300 bg-white hover:bg-blue-50 text-sm font-bold text-[#0066B2] items-center gap-1.5 cursor-pointer">
                        <DoorOpen className="w-4 h-4" aria-hidden />{s.action.label}
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="coach-h">
            <h3 id="coach-h" className="text-base font-extrabold text-slate-900">{tr('Where to stand', 'எங்கே நிற்பது')}</h3>
            <p className="text-sm text-slate-600 mb-3">{tr('Estimated load per coach, front to rear. Middle coaches fill first because most stairs lead there.', 'பெட்டி வாரியான மதிப்பிடப்பட்ட நெரிசல், முன்னிருந்து பின். பெரும்பாலான படிக்கட்டுகள் நடுவில் இறங்குவதால் நடு பெட்டிகள் முதலில் நிரம்பும்.')}</p>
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
                  <span className="font-bold text-slate-900">{tr('Train load', 'ரயில் நெரிசல்')}{train.transfers ? tr(' (busiest leg)', ' (அதிக நெரிசல் பகுதி)') : ''}</span>
                  <span className="font-mono font-extrabold text-[#0066B2]">{train.capacityPercentage}% → {train.boardingProbability}% {tr('boarding', 'ஏறும் வாய்ப்பு')}</span>
                </li>
              </ol>
              <p className="text-sm text-slate-700">
                {tr('The platform forecast comes from the crowd model. The other adjustments are fixed, documented rules. Boarding chance is the chance of getting on this train rather than the next; it drops quickly above ~90% load.',
                  'நடைமேடை கணிப்பு நெரிசல் மாதிரியிலிருந்து வருகிறது; மற்ற மாற்றங்கள் நிலையான, ஆவணப்படுத்தப்பட்ட விதிகள். ஏறும் வாய்ப்பு என்பது அடுத்த ரயிலுக்குப் பதிலாக இந்த ரயிலில் ஏறும் வாய்ப்பு; ~90% நெரிசலுக்கு மேல் அது வேகமாகக் குறையும்.')}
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
