import React, { useMemo } from 'react';
import {
  ArrowUpDown, ChevronDown, ChevronRight, Clock, CreditCard, Flag, Info, Map as MapIcon, MapPin, Repeat, Armchair, TrainFront,
} from 'lucide-react';
import { RouteStop, Language, CrowdLevel, JourneyOptionType } from '../types';
import { TripPlan, PlannedTrain, coachAdvice, recommendTrain } from '../utils/journeyEngine';
import { formatClock, stationShort, resolveStation } from '../utils/network';
import { getCrowdAccessibleLabel } from '../utils/translations';
import { useClock } from '../clock';

interface HomeDashboardProps {
  plan: TripPlan;
  currentStop: RouteStop;
  destination: string;
  language?: Language;
  /** Minutes to reach the platform; 0 when planning for a chosen time. */
  walkMinutes?: number;
  message?: string;
  onOpenFrom: () => void;
  onOpenTo: () => void;
  onSwap: () => void;
  onOpenTime: () => void;
  onOpenDetails: (train: PlannedTrain) => void;
  onStartTrip: (train: PlannedTrain) => void;
  onOpenMap: () => void;
  onOpenModelInfo: () => void;
}

export function crowdDotClass(level: CrowdLevel): string {
  return level === 'Low' ? 'bg-emerald-500' : level === 'Moderate' ? 'bg-amber-500' : level === 'High' ? 'bg-orange-500' : 'bg-rose-600';
}

const TAG: Record<JourneyOptionType, { en: string; ta: string; cls: string }> = {
  fastest: { en: 'Fastest', ta: 'வேகமானது', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  least_crowded: { en: 'Least crowded', ta: 'குறைந்த நெரிசல்', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  fewest_transfers: { en: 'Fewest changes', ta: 'குறைந்த மாற்றம்', cls: 'bg-purple-50 text-purple-800 border-purple-200' },
};

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  plan, currentStop, destination, language = 'en', walkMinutes = 0, message, onOpenFrom, onOpenTo, onSwap, onOpenTime,
  onOpenDetails, onStartTrip, onOpenMap, onOpenModelInfo,
}) => {
  const isTa = language === 'ta';
  const tr = (en: string, ta: string) => (isTa ? ta : en);
  const clock = useClock();
  const dest = resolveStation(destination);
  const rec = useMemo(() => recommendTrain(plan.trains, language), [plan.trains, language]);
  const tagsById = useMemo(() => new Map(plan.options.map(o => [o.train.id, o.types])), [plan.options]);
  const others = plan.trains.filter(t => t.id !== rec?.train.id);

  const leaveText = (t: PlannedTrain) => {
    const wait = t.departMinute - clock.minute;
    if (!clock.isLive) return tr(`Leaves ${formatClock(t.departMinute)}`, `${formatClock(t.departMinute)} க்கு புறப்படும்`);
    if (wait <= 0) return tr('Leaving now', 'இப்போது புறப்படுகிறது');
    return tr(`Leaves in ${wait} min`, `${wait} நிமிடத்தில் புறப்படும்`);
  };

  /** When to set off for the platform, given the walking time (only when leaving now). */
  const setOffText = (t: PlannedTrain) => {
    if (!clock.isLive || walkMinutes <= 0) return null;
    const slack = t.departMinute - clock.minute - walkMinutes;
    if (slack <= 1) return tr('Head to the platform now', 'இப்போதே நடைமேடைக்குச் செல்லவும்');
    return tr(`Set off for the platform in ${slack} min (by ${formatClock(t.departMinute - walkMinutes)})`,
      `${slack} நிமிடத்தில் நடைமேடைக்குப் புறப்படவும் (${formatClock(t.departMinute - walkMinutes)} க்குள்)`);
  };

  return (
    <div className="pb-28 lg:pb-10 max-w-2xl lg:max-w-6xl mx-auto grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-6 lg:items-start">
      <div className="space-y-4 min-w-0">
      {/* Where and when */}
      <section className="bg-white border border-slate-200 rounded-3xl p-3 shadow-xs" aria-label={tr('Your trip', 'உங்கள் பயணம்')}>
        <div className="flex items-stretch gap-2">
          <div className="flex-1 min-w-0 space-y-2">
            <button type="button" onClick={onOpenFrom} aria-label={tr(`From ${currentStop.short}. Change`, `${currentStop.short} இலிருந்து. மாற்று`)}
              className="w-full min-h-12 px-3 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 flex items-center gap-2.5 text-left cursor-pointer">
              <MapPin className="w-4 h-4 text-[#0066B2] shrink-0" />
              <span className="text-xs font-semibold text-slate-600 w-9 shrink-0">{tr('From', 'இருந்து')}</span>
              <span className="text-base font-extrabold text-slate-900 truncate flex-1">{currentStop.short}</span>
              <ChevronDown className="w-4 h-4 text-slate-600 shrink-0" />
            </button>
            <button type="button" onClick={onOpenTo} aria-label={tr(`To ${dest?.short ?? 'destination'}. Change`, `${dest?.short ?? ''} வரை. மாற்று`)}
              className="w-full min-h-12 px-3 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 flex items-center gap-2.5 text-left cursor-pointer">
              <Flag className="w-4 h-4 text-slate-900 shrink-0" />
              <span className="text-xs font-semibold text-slate-600 w-9 shrink-0">{tr('To', 'வரை')}</span>
              <span className="text-base font-extrabold text-slate-900 truncate flex-1">{dest?.short ?? tr('Choose', 'தேர்வு')}</span>
              <ChevronDown className="w-4 h-4 text-slate-600 shrink-0" />
            </button>
          </div>
          <button type="button" onClick={onSwap} disabled={!dest} aria-label={tr('Swap start and destination', 'நிலையங்களை மாற்று')}
            className="w-11 shrink-0 rounded-2xl border border-slate-200 hover:bg-blue-50 text-slate-700 flex items-center justify-center disabled:opacity-40 cursor-pointer">
            <ArrowUpDown className="w-5 h-5" />
          </button>
        </div>
        <button type="button" onClick={onOpenTime} aria-label={tr(`Travel time: ${clock.isLive ? `now, ${walkMinutes} min to platform` : `${clock.dayName} ${clock.timeLabel}`}. Change`, 'பயண நேரத்தை மாற்று')}
          className="mt-2 w-full min-h-11 px-3 rounded-2xl hover:bg-slate-50 flex items-center gap-2 text-left cursor-pointer">
          <Clock className="w-4 h-4 text-slate-600 shrink-0" />
          <span className="text-sm font-semibold text-slate-900">
            {clock.isLive ? tr('Now', 'இப்போது') : clock.dayName} · {clock.timeLabel}
            {clock.isLive && <span className="font-normal text-slate-600"> · {tr(`${walkMinutes} min to platform`, `நடைமேடைக்கு ${walkMinutes} நிமி`)}</span>}
          </span>
          {clock.isPeak && <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900">{tr('Peak hours', 'உச்ச நேரம்')}</span>}
          <span className="ml-auto text-sm font-bold text-[#0066B2]">{tr('Change', 'மாற்று')}</span>
        </button>
      </section>

      {/* The answer */}
      {!rec ? (
        <section className="bg-white border border-slate-200 rounded-3xl p-6 text-center space-y-3" role="status">
          <TrainFront className="w-8 h-8 text-slate-600 mx-auto" />
          <h1 className="text-lg font-extrabold text-slate-900">
            {plan.status === 'closed' ? tr('The metro is closed at this time', 'இந்த நேரத்தில் மெட்ரோ இயங்காது') : tr('No train to suggest', 'பரிந்துரைக்க ரயில் இல்லை')}
          </h1>
          <p className="text-sm text-slate-600">
            {message || (plan.status === 'closed'
              ? tr('Trains run from 05:00 to 23:00. Choose another time.', 'ரயில்கள் 05:00 முதல் 23:00 வரை இயங்கும். வேறு நேரத்தைத் தேர்வு செய்யவும்.')
              : tr('Choose where you are going.', 'நீங்கள் செல்லும் இடத்தைத் தேர்வு செய்யவும்.'))}
          </p>
          <div className="flex gap-2 justify-center">
            {plan.status === 'closed' && (
              <button type="button" onClick={onOpenTime} className="min-h-11 px-4 rounded-xl bg-[#0066B2] text-white text-sm font-bold cursor-pointer">{tr('Change time', 'நேரத்தை மாற்று')}</button>
            )}
            {(plan.status === 'same_station' || plan.status === 'unknown_station') && (
              <button type="button" onClick={onOpenTo} className="min-h-11 px-4 rounded-xl bg-[#0066B2] text-white text-sm font-bold cursor-pointer">{tr('Choose destination', 'இடத்தைத் தேர்வு செய்')}</button>
            )}
          </div>
        </section>
      ) : (
        <section className="bg-white border-2 border-[#0066B2] rounded-3xl p-4 sm:p-5 shadow-sm space-y-3 animate-fade-up" aria-labelledby="answer-title">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0066B2] uppercase tracking-wide">{tr('Take this train', 'இந்த ரயிலில் செல்லவும்')}</p>
              <h1 id="answer-title" className="text-xl font-extrabold text-slate-900 leading-tight">
                {rec.train.routeNumber} <span className="text-base font-semibold text-slate-600">{tr(`towards ${rec.train.terminusName}`, `${rec.train.terminusName} நோக்கி`)}</span>
              </h1>
            </div>
            <span className={`shrink-0 w-3 h-3 mt-1.5 rounded-full ${rec.train.lineColor === 'green' ? 'bg-emerald-600' : 'bg-[#0066B2]'}`} aria-hidden />
          </div>

          <div>
            <p className="text-2xl font-extrabold text-slate-900 font-mono">{leaveText(rec.train)}</p>
            {setOffText(rec.train) && <p className="text-sm font-bold text-emerald-800">{setOffText(rec.train)}</p>}
            <p className="text-sm text-slate-700 font-mono">
              {formatClock(rec.train.departMinute)} → {formatClock(rec.train.arriveMinute)} · {rec.train.arriveMinute - rec.train.departMinute} {tr('min', 'நிமி')} · {rec.train.stopsCount} {tr('stops', 'நிறுத்தங்கள்')}
            </p>
          </div>

          <ul className="flex flex-wrap gap-1.5 text-sm">
            <li className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-800 font-semibold flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-full ${crowdDotClass(rec.train.crowdLevel)}`} aria-hidden />
              {getCrowdAccessibleLabel(rec.train.crowdLevel, language)}
            </li>
            <li className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-800 font-semibold flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" aria-hidden />₹{rec.train.tokenFare} <span className="font-normal text-slate-600">(₹{rec.train.cardFare} {tr('card/QR', 'கார்டு/QR')})</span>
            </li>
            <li className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-800 font-semibold flex items-center gap-1.5">
              <Repeat className="w-3.5 h-3.5" aria-hidden />
              {rec.train.transferAt ? tr(`Change at ${stationShort(rec.train.transferAt)}`, `${stationShort(rec.train.transferAt)} இல் மாற்றம்`) : tr('No change', 'நேரடி ரயில்')}
            </li>
            <li className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-800 font-semibold flex items-center gap-1.5">
              <Armchair className="w-3.5 h-3.5" aria-hidden />{tr(`Coach ${coachAdvice(rec.train.coachLoads).index + 1}`, `பெட்டி ${coachAdvice(rec.train.coachLoads).index + 1}`)}
            </li>
          </ul>

          <p className="text-sm text-slate-700"><span className="font-bold">{tr('Why: ', 'ஏன்: ')}</span>{rec.reason}</p>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button type="button" onClick={() => onOpenDetails(rec.train)}
              className="min-h-12 rounded-2xl border border-slate-300 text-slate-900 text-sm font-bold hover:bg-slate-50 cursor-pointer">
              {tr('Steps & coaches', 'படிகள் & பெட்டிகள்')}
            </button>
            <button type="button" onClick={() => onStartTrip(rec.train)}
              className="min-h-12 rounded-2xl bg-[#0066B2] hover:bg-[#00589a] text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer">
              <TrainFront className="w-4 h-4" aria-hidden />{tr('Start trip', 'பயணம் தொடங்கு')}
            </button>
          </div>
        </section>
      )}

      </div>

      <div className="space-y-4 min-w-0">
      {/* Other trains */}
      {others.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-3xl p-2 shadow-xs" aria-labelledby="other-trains">
          <h2 id="other-trains" className="px-3 pt-2 pb-1 text-sm font-extrabold text-slate-900">{tr('Other trains', 'மற்ற ரயில்கள்')}</h2>
          <ul>
            {others.map(t => (
              <li key={t.id}>
                <button type="button" onClick={() => onOpenDetails(t)}
                  className="w-full min-h-14 px-3 py-2 rounded-2xl hover:bg-slate-50 flex items-center gap-3 text-left cursor-pointer">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-slate-900 font-mono">
                      {formatClock(t.departMinute)} → {formatClock(t.arriveMinute)}
                      <span className="font-sans font-normal text-slate-600"> · {t.arriveMinute - t.departMinute} {tr('min', 'நிமி')}</span>
                    </span>
                    <span className="block text-xs text-slate-600 truncate">
                      {t.routeNumber} · {t.transferAt ? tr(`change at ${stationShort(t.transferAt)}`, `${stationShort(t.transferAt)} இல் மாற்றம்`) : tr('direct', 'நேரடி')}
                      {(tagsById.get(t.id) ?? []).map(k => ` · ${isTa ? TAG[k].ta : TAG[k].en}`).join('')}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 shrink-0">
                    <span className={`w-2.5 h-2.5 rounded-full ${crowdDotClass(t.crowdLevel)}`} aria-hidden />
                    <span className="sr-only">{getCrowdAccessibleLabel(t.crowdLevel, language)}, </span>{t.capacityPercentage}%
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-600 shrink-0" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <p className="px-3 pb-2 text-xs text-slate-600">{tr('% is the predicted train load. Tap a train for steps and coach advice.', '% என்பது கணிக்கப்பட்ட ரயில் நெரிசல்.')}</p>
        </section>
      )}

      <button type="button" onClick={onOpenMap}
        className="w-full min-h-14 px-4 rounded-3xl bg-white border border-slate-200 hover:bg-slate-50 flex items-center gap-3 text-left cursor-pointer">
        <MapIcon className="w-5 h-5 text-[#0066B2] shrink-0" aria-hidden />
        <span className="flex-1 text-sm">
          <span className="block font-bold text-slate-900">{tr('Route map, departures and crowding', 'வழி வரைபடம், புறப்பாடுகள், நெரிசல்')}</span>
          <span className="block text-xs text-slate-600">{tr('See every station on the way', 'வழியில் உள்ள நிலையங்கள்')}</span>
        </span>
        <ChevronRight className="w-4 h-4 text-slate-600" aria-hidden />
      </button>

      <p className="text-xs text-slate-600 px-2 flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
        <span>
          {tr('Times and fares follow the CMRL timetable and fare chart. Crowding is a model prediction, trained on synthetic data.', 'நேரங்கள், கட்டணங்கள் CMRL அட்டவணையிலிருந்து. நெரிசல் ஒரு மாதிரி கணிப்பு (செயற்கை தரவு).')}{' '}
          <button type="button" onClick={onOpenModelInfo} className="underline font-semibold text-slate-800 cursor-pointer">{tr('About the model', 'மாதிரி பற்றி')}</button>
        </span>
      </p>
      </div>
    </div>
  );
};
