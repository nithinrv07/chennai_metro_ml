import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  TrainFront, MapPin, Sparkles, ArrowRight, Clock, AlertTriangle, Armchair, Compass, ChevronRight,
  Target, Search, Layers, Info, ArrowUpDown, Check, ChevronDown, ChevronUp, Repeat,
} from 'lucide-react';
import { RouteStop, Language, TelemetryDataSource, CrowdLevel } from '../types';
import { POPULAR_DESTINATIONS, ALL_METRO_STATIONS, stopById } from '../data/transitData';
import { DayOfWeek } from '../utils/timeManager';
import { LineStatusChart } from './LineStatusChart';
import { translations, getCrowdAccessibleLabel } from '../utils/translations';
import { TripPlan, PlannedTrain, departureBoard } from '../utils/journeyEngine';
import { formatClock, stationShort, resolveStation, CARD_DISCOUNT_PCT } from '../utils/network';
import { useClock } from '../clock';

interface HomeDashboardProps {
  plan: TripPlan;
  selectedTrain: PlannedTrain | null;
  currentStop: RouteStop;
  selectedDestination: string;
  simulatedTime: string;
  dayName: DayOfWeek;
  isPeak: boolean;
  peakLabel: string;
  isLiveClock: boolean;
  language?: Language;
  telemetrySource: TelemetryDataSource;
  errorMessage?: string;
  onOpenTimeModal: () => void;
  onOpenStationModal: () => void;
  onSelectStation: (station: RouteStop) => void;
  onSelectDestination: (dest: string) => void;
  onSelectBus: (bus: PlannedTrain) => void;
  onOpenBoardingEngine: (busId?: string) => void;
  onOpenMetroMap?: () => void;
  onStartTrip: (bus: PlannedTrain) => void;
  onResetToMorning: () => void;
}

export function crowdDotClass(level: CrowdLevel): string {
  return level === 'Low' ? 'bg-emerald-500' : level === 'Moderate' ? 'bg-amber-500' : level === 'High' ? 'bg-orange-500' : 'bg-rose-600';
}

const COACH_LABELS = ['Coach 1 · women', 'Coach 2', 'Coach 3', 'Coach 4'];
const COACH_LABELS_TA = ['பெட்டி 1 · பெண்கள்', 'பெட்டி 2', 'பெட்டி 3', 'பெட்டி 4'];

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  plan, selectedTrain, currentStop, selectedDestination, simulatedTime, dayName, isPeak, peakLabel, isLiveClock,
  language = 'en', telemetrySource, errorMessage, onOpenTimeModal, onOpenStationModal, onSelectStation,
  onSelectDestination, onSelectBus, onOpenBoardingEngine, onOpenMetroMap, onStartTrip, onResetToMorning,
}) => {
  const t = translations[language];
  const isTa = language === 'ta';
  const clock = useClock();
  const [searchQuery, setSearchQuery] = useState('');
  const [showDestPicker, setShowDestPicker] = useState(false);
  const [showWhy, setShowWhy] = useState(false);

  const destination = resolveStation(selectedDestination);
  const activeTrain = selectedTrain;
  const activeOption = plan.options.find(o => o.train.id === activeTrain?.id);

  const board = useMemo(
    () => departureBoard(currentStop.id, clock.dayIndex, clock.minute),
    [currentStop.id, clock.dayIndex, clock.minute, clock.modelVersion],
  );

  const q = searchQuery.trim().toLowerCase();
  const placeMatches = POPULAR_DESTINATIONS.filter(d => !q || d.label.toLowerCase().includes(q) || d.category.toLowerCase().includes(q));
  const stationMatches = ALL_METRO_STATIONS.filter(s => !q || s.name.toLowerCase().includes(q) || s.short.toLowerCase().includes(q)
    || (s.tamilName ?? '').includes(searchQuery.trim()));

  const handleSwap = () => {
    if (!destination) return;
    const newOrigin = stopById(destination.id);
    if (!newOrigin) return;
    const oldOrigin = currentStop;
    onSelectStation(newOrigin);
    onSelectDestination(oldOrigin.name);
  };

  const sourceBadge = telemetrySource === 'predicted'
    ? { cls: 'bg-purple-50 text-purple-800 border-purple-200', dot: 'bg-purple-600', text: t.predictedSource }
    : telemetrySource === 'snapshot'
    ? { cls: 'bg-indigo-50 text-indigo-800 border-indigo-200', dot: 'bg-indigo-500', text: t.snapshotSource }
    : { cls: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400', text: t.closedSource };

  const coachLabels = isTa ? COACH_LABELS_TA : COACH_LABELS;

  return (
    <div id="home-dashboard-view" className="space-y-6 pb-24 w-full">
      {/* 1. Journey planner */}
      <section id="hero-journey-planner-card" className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-7 shadow-xs relative" aria-label="Journey planner">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-5 border-b border-slate-100">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight font-heading">{t.heroQuestion}</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 font-medium">{t.heroSubtitle}</p>
          </div>
          <div
            id="telemetry-source-badge"
            title={telemetrySource === 'snapshot'
              ? 'The Python model API is not reachable, so predictions from the same trained model bundled with this app are used.'
              : telemetrySource === 'predicted' ? 'Predictions are served by the live Python model API.' : ''}
            className={`self-start md:self-center shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${sourceBadge.cls}`}
          >
            <span className={`inline-flex rounded-full h-2 w-2 ${sourceBadge.dot}`} />
            <span>{sourceBadge.text}</span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label htmlFor="planner-from-station" className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{t.fromLabel}</label>
            <button id="planner-from-station" type="button" onClick={onOpenStationModal}
              className="w-full text-left p-3.5 rounded-2xl bg-slate-50 hover:bg-blue-50/60 border border-slate-200 hover:border-blue-300 transition-all flex items-center justify-between cursor-pointer group">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#0066B2] flex items-center justify-center shrink-0"><MapPin className="w-4 h-4" /></div>
                <div className="min-w-0">
                  <div className="text-sm font-black text-slate-900 truncate">{currentStop.short}</div>
                  <div className="text-[10px] text-slate-400 truncate">{currentStop.tamilName}</div>
                </div>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>

          <div className="md:col-span-1 flex justify-center -my-1 md:my-0 md:pb-2.5">
            <button id="swap-journey-stations-btn" type="button" onClick={handleSwap} title={t.swapTooltip} aria-label={t.swapTooltip}
              className="w-9 h-9 rounded-full bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-slate-600 hover:text-[#0066B2] flex items-center justify-center shadow-xs transition-all active:scale-90 cursor-pointer">
              <ArrowUpDown className="w-4 h-4" />
            </button>
          </div>

          <div className="md:col-span-4">
            <label htmlFor="planner-to-destination" className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{t.toLabel}</label>
            <button id="planner-to-destination" type="button" onClick={() => setShowDestPicker(!showDestPicker)} aria-expanded={showDestPicker}
              className="w-full text-left p-3.5 rounded-2xl bg-slate-50 hover:bg-blue-50/60 border border-slate-200 hover:border-blue-300 transition-all flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0"><Compass className="w-4 h-4" /></div>
                <div className="min-w-0">
                  <div className="text-sm font-black text-slate-900 truncate">{destination?.short ?? selectedDestination}</div>
                  <div className="text-[10px] text-slate-400 truncate">{destination?.tamil ?? ''}</div>
                </div>
              </div>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${showDestPicker ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="planner-time-selector" className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{t.departLabel}</label>
            <button id="planner-time-selector" type="button" onClick={onOpenTimeModal}
              className="w-full p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-800 flex items-center justify-between cursor-pointer gap-2">
              <span className="flex items-center gap-1.5 min-w-0">
                <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="font-mono truncate">{isLiveClock ? (isTa ? 'இப்போது' : 'Now') + ' · ' : `${dayName.slice(0, 3)} · `}{simulatedTime}</span>
              </span>
              <span title={peakLabel} className={`text-[9px] px-1.5 py-0.5 rounded font-extrabold uppercase shrink-0 ${isPeak ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                {isPeak ? (isTa ? 'உச்சம்' : 'Peak') : (isTa ? 'சாதாரணம்' : 'Off-peak')}
              </span>
            </button>
          </div>
        </div>

        <AnimatePresence>
          {showDestPicker && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
              className="mt-4 pt-4 border-t border-slate-100 space-y-3 overflow-hidden">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} autoFocus
                  aria-label={isTa ? 'நிலையம் அல்லது இடத்தைத் தேடுக' : 'Search a station or place'}
                  placeholder={isTa ? 'நிலையம் அல்லது இடம் (எ.கா. எழும்பூர், விமான நிலையம்)' : 'Station or place (e.g. Egmore, Airport, Marina)'}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white" />
              </div>
              <div className="max-h-72 overflow-y-auto pr-1 space-y-3">
                {placeMatches.length > 0 && (
                  <div>
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1.5">{isTa ? 'பிரபல இடங்கள்' : 'Popular places'}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {placeMatches.map(d => (
                        <button key={d.id} type="button"
                          onClick={() => { onSelectDestination(stopById(d.stationId)!.name); setShowDestPicker(false); setSearchQuery(''); }}
                          className="p-2.5 rounded-xl text-left border text-xs bg-white border-slate-200 hover:bg-slate-50 cursor-pointer">
                          <div className="font-bold text-slate-900 truncate">{d.label}</div>
                          <div className="text-[10px] text-slate-400">{isTa ? 'நிலையம்' : 'Station'}: {stationShort(d.stationId)}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1.5">{isTa ? 'எல்லா நிலையங்களும்' : 'All stations'} ({stationMatches.length})</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {stationMatches.map(s => (
                      <button key={s.id} type="button" disabled={s.id === currentStop.id}
                        onClick={() => { onSelectDestination(s.name); setShowDestPicker(false); setSearchQuery(''); }}
                        className={`p-2.5 rounded-xl text-left border text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          destination?.id === s.id ? 'bg-blue-50 border-blue-400' : 'bg-white border-slate-200 hover:bg-slate-50'}`}>
                        <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                          {s.lines.map(l => <span key={l} className={`w-2 h-2 rounded-full shrink-0 ${l === 'blue' ? 'bg-[#0066B2]' : 'bg-emerald-600'}`} />)}
                          {s.short}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">{s.tamilName}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* 2. Status states */}
      {errorMessage ? (
        <div id="journey-error-banner" role="alert" className="bg-rose-50 border border-rose-200 rounded-3xl p-6 text-center space-y-2">
          <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
          <p className="text-sm font-bold text-rose-900">{errorMessage}</p>
        </div>
      ) : plan.status === 'closed' ? (
        <div id="metro-closed-state" className="bg-white rounded-3xl p-8 border border-slate-200 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto"><Clock className="w-7 h-7" /></div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight">{t.closedTitle}</h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">{t.closedDesc}</p>
          <button onClick={onResetToMorning}
            className="px-5 py-2.5 rounded-2xl bg-[#0066B2] hover:bg-blue-600 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer">
            <Clock className="w-4 h-4" />
            <span>{isTa ? 'காலை 08:45 க்கு திட்டமிடு' : 'Plan for 08:45 AM instead'}</span>
          </button>
        </div>
      ) : (
        <>
          {/* 3. Journey options */}
          <section id="journey-comparison-section" className="space-y-3" aria-label="Journey options">
            <div className="flex items-end justify-between gap-2">
              <div>
                <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest block">
                  {stationShort(currentStop.id)} → {destination?.short}
                </span>
                <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                  {plan.options.length === 1
                    ? (isTa ? 'ஒரே சிறந்த தேர்வு' : 'One clear best option')
                    : (isTa ? `${plan.options.length} தேர்வுகள்` : `${plan.options.length} options to compare`)}
                </h2>
              </div>
              {plan.options[0] && (
                <span className="text-xs font-mono text-slate-600 bg-white border border-slate-200 px-3 py-1 rounded-xl font-bold shrink-0">
                  {plan.options[0].stopsCount} {isTa ? 'நிலையங்கள்' : 'stops'}
                </span>
              )}
            </div>
            {plan.options.length === 1 && (
              <p className="text-xs text-slate-500">
                {isTa ? 'அடுத்த ரயில் ஒரே நேரத்தில் வேகமானதும், நெரிசல் குறைந்ததும், நேரடியானதும் ஆகும்.' : 'The same train is the fastest, the least crowded and needs the fewest changes, so there is nothing to trade off.'}
              </p>
            )}

            <div className={`grid grid-cols-1 gap-3.5 ${plan.options.length === 3 ? 'md:grid-cols-3' : plan.options.length === 2 ? 'md:grid-cols-2' : ''}`}>
              {plan.options.map(option => {
                const train = option.train as PlannedTrain;
                const isSelected = activeTrain?.id === train.id;
                const wait = train.departMinute - clock.minute;
                return (
                  <button key={train.id} id={`journey-card-${option.type}`} type="button" onClick={() => onSelectBus(train)} aria-pressed={isSelected}
                    className={`text-left p-4 sm:p-5 rounded-3xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected ? 'bg-blue-50/70 border-[#0066B2] ring-2 ring-blue-500/20' : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70'}`}>
                    <div>
                      <div className="flex items-start justify-between gap-1.5 mb-2">
                        <div className="flex flex-wrap gap-1">
                          {option.types.map(ty => (
                            <span key={ty} className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider border ${
                              ty === 'fastest' ? 'bg-blue-100 text-[#0066B2] border-blue-200'
                                : ty === 'least_crowded' ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : 'bg-purple-100 text-purple-800 border-purple-200'}`}>
                              {ty === 'fastest' ? (isTa ? 'அதிவேகம்' : 'Fastest') : ty === 'least_crowded' ? (isTa ? 'குறைந்த நெரிசல்' : 'Least crowded') : (isTa ? 'குறைந்த மாற்றம்' : 'Fewest changes')}
                            </span>
                          ))}
                        </div>
                        {isSelected && (
                          <span className="flex items-center gap-1 text-[10px] text-white font-extrabold bg-[#0066B2] px-2 py-0.5 rounded-full shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />{isTa ? 'தேர்வு' : 'Selected'}
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-black text-slate-900 tracking-tight">
                        {formatClock(train.departMinute)} → {formatClock(train.arriveMinute)}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {wait <= 0 ? (isTa ? 'இப்போது புறப்படுகிறது' : 'Leaving now') : (isTa ? `${wait} நிமிடத்தில் புறப்படும்` : `Leaves in ${wait} min`)} · {train.routeNumber} {isTa ? 'நோக்கி' : 'towards'} {train.terminusName}
                      </p>

                      <div className="mt-3 pt-3 border-t border-slate-100/90 grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">{isTa ? 'மொத்த நேரம்' : 'Total time'}</span>
                          <span className="text-lg font-black text-slate-900 font-mono tracking-tight">{option.durationFormatted}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">{t.fareLabel}</span>
                          <span className="text-lg font-black text-slate-900 font-mono tracking-tight">{option.fare}</span>
                          <span className="block text-[10px] text-emerald-700 font-semibold">{option.singaraFare} {isTa ? 'கார்டு/QR உடன்' : 'with card / QR'}</span>
                        </div>
                      </div>

                      <div className="mt-3 space-y-1.5 text-[11px]">
                        <div className="flex items-start gap-1.5 text-slate-600 font-medium">
                          {train.transfers ? <Repeat className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" /> : <TrainFront className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />}
                          <span>{option.transferInstruction}{train.secondLeg ? ` (${isTa ? 'அடுத்த ரயில்' : 'next train'} ${formatClock(train.secondLeg.depart)})` : ''}</span>
                        </div>
                        <div className="flex items-start gap-1.5 text-slate-600 font-medium">
                          <Armchair className="w-3.5 h-3.5 text-[#0066B2] shrink-0 mt-0.5" />
                          <span>{option.coachRecommendation}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100/80 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full ${crowdDotClass(option.crowdLevel)}`} />
                        {getCrowdAccessibleLabel(option.crowdLevel, language)}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 text-right" title={isTa ? 'இந்த ரயிலில் ஏறும் வாய்ப்பு' : 'Chance you can board this train (not have to wait for the next one)'}>
                        {isTa ? 'ஏறும் வாய்ப்பு' : 'Boarding chance'} <span className="font-mono font-black text-[#0066B2]">{option.boardingProbability}%</span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Selected train details */}
          {activeTrain && (
            <section id="selected-train-card" className="bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-7 shadow-xs" aria-label="Selected train">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2.5 py-0.5 text-[11px] font-black rounded-lg uppercase tracking-wider border ${
                      activeTrain.lineColor === 'green' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-blue-50 text-[#0066B2] border-blue-200'}`}>
                      {activeTrain.lineType}
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg">{activeTrain.routeNumber}</span>
                    <span className="text-xs font-semibold text-slate-600 bg-slate-50 px-2 py-0.5 rounded-lg border border-slate-200" title={isTa ? 'நேர அட்டவணைப்படி' : 'Position according to the timetable'}>
                      {activeTrain.currentLocation}
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">{activeTrain.name}</h3>
                  <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm text-slate-600 font-medium">
                    <span className="flex items-center gap-1.5 font-bold text-slate-900">
                      <Clock className="w-4 h-4 text-[#0066B2]" />
                      {t.arrivingIn} <span className="text-[#0066B2] font-black font-mono">{activeTrain.arrivalMinutes} {isTa ? 'நிமி' : 'min'}</span>
                      <span className="text-xs text-slate-400 font-mono">({activeTrain.realArrivalTime})</span>
                    </span>
                    <span className="text-slate-300">•</span>
                    <span>{isTa ? 'சேரும் நேரம்' : 'Arrives'} <strong className="text-slate-900">{formatClock(activeTrain.arriveMinute)}</strong></span>
                  </div>
                  <div className="pt-1 flex items-center gap-3 flex-wrap">
                    <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700">
                      <span className={`w-2.5 h-2.5 rounded-full ${crowdDotClass(activeTrain.crowdLevel)}`} />
                      {getCrowdAccessibleLabel(activeTrain.crowdLevel, language)} · ~{activeTrain.capacityPercentage}%
                    </span>
                    <span className="text-xs text-slate-500 font-medium">
                      ~<span className="font-mono font-bold text-emerald-700">{activeTrain.seatsAvailable}</span> {isTa ? 'காலி இருக்கைகள் (மதிப்பீடு)' : 'free seats (estimate)'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
                  <button id="board-selected-train-btn" type="button" onClick={() => onStartTrip(activeTrain)}
                    className="py-3.5 px-6 rounded-2xl bg-gradient-to-r from-[#0066B2] to-[#004b85] text-white font-black text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all cursor-pointer">
                    <TrainFront className="w-4 h-4" /><span>{isTa ? 'இந்தப் பயணத்தைத் தொடங்கு' : 'Start this trip'}</span><ArrowRight className="w-4 h-4" />
                  </button>
                  <button id="toggle-why-recommendation-btn" type="button" onClick={() => setShowWhy(!showWhy)} aria-expanded={showWhy}
                    className="py-2.5 px-4 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                    <Info className="w-3.5 h-3.5 text-[#0066B2]" />
                    <span>{showWhy ? t.hideRecBtn : (isTa ? 'இந்த மதிப்பீடு எப்படி?' : 'How is this estimated?')}</span>
                    {showWhy ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <AnimatePresence>
                {showWhy && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                    className="mt-6 pt-5 border-t border-slate-100 space-y-4 overflow-hidden">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#0066B2]" />
                        <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">{isTa ? 'கணிப்பு காரணிகள்' : 'What goes into this estimate'}</h4>
                      </div>
                      <span className="text-xs font-mono text-emerald-700 font-bold bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                        {t.mlConfidence}: {activeTrain.confidenceScore}%
                      </span>
                    </div>

                    <ul className="space-y-2">
                      {activeTrain.factors.map((f, i) => (
                        <li key={i} className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex items-start justify-between gap-3 text-xs">
                          <div>
                            <div className="font-bold text-slate-900">{f.label}</div>
                            <div className="text-slate-500 mt-0.5">{f.detail}</div>
                          </div>
                          <span className={`font-mono font-black shrink-0 ${i === 0 ? 'text-slate-700' : f.points < 0 ? 'text-emerald-700' : f.points > 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                            {i === 0 ? `${f.points}%` : `${f.points > 0 ? '+' : ''}${f.points}%`}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2.5">
                        <Layers className="w-3.5 h-3.5 text-[#0066B2]" />
                        {isTa ? 'பெட்டி வாரியான நெரிசல் (மதிப்பீடு)' : 'Estimated load by coach'}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {activeTrain.coachLoads.map((load, i) => (
                          <div key={i} className="p-2.5 rounded-xl bg-white border border-slate-200 text-center">
                            <span className="text-[10px] font-bold text-slate-400 block">{coachLabels[i]}</span>
                            <span className="text-xs font-black text-slate-800 font-mono">{load}%</span>
                          </div>
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-2.5">{activeTrain.coachReason}</p>
                    </div>

                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {isTa
                        ? 'ரயில் நேரங்கள் அதிகாரப்பூர்வ CMRL நேர அட்டவணையிலிருந்து. கட்டணம் அதிகாரப்பூர்வ கட்டண அட்டவணையிலிருந்து. நடைமேடை நெரிசல் பயிற்சி பெற்ற மாதிரியின் கணிப்பு; ரயில் நெரிசல் அதிலிருந்து திசை, தொடக்க நிலையம், ரயில் இடைவெளி கொண்டு மதிப்பிடப்படுகிறது.'
                        : `Train times follow the official CMRL timetable and fares the official fare chart (${CARD_DISCOUNT_PCT}% off with card or QR). Platform crowding is predicted by the trained model; train load is then adjusted for travel direction, how far the train has come, and how often trains run. Coach 1 is reserved for women.`}
                    </p>

                    <button type="button" onClick={() => onOpenBoardingEngine(activeTrain.id)}
                      className="text-xs font-bold text-[#0066B2] hover:underline flex items-center gap-1 cursor-pointer">
                      <Target className="w-3.5 h-3.5" /><span>{isTa ? 'ரயில்களை ஒப்பிடு' : 'Compare with the next trains'}</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          )}

          {/* 5. Map banner */}
          {onOpenMetroMap && (
            <button type="button" onClick={onOpenMetroMap}
              className="w-full text-left bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#0a2540] rounded-3xl p-5 sm:p-6 text-white border border-slate-800 shadow-md cursor-pointer group hover:border-blue-500/50 transition-all">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="p-3 rounded-2xl bg-blue-600/20 text-[#38BDF8] border border-blue-500/30 shrink-0"><Compass className="w-6 h-6" /></div>
                  <div>
                    <h3 className="text-base sm:text-lg font-black tracking-tight flex items-center gap-2">
                      {isTa ? 'வழித்தடத்தை வரைபடத்தில் பார்' : 'See your route on the map'}
                    </h3>
                    <p className="text-xs text-slate-300 font-medium">
                      {isTa ? 'ஒவ்வொரு நிலையத்திலும் கணிக்கப்பட்ட நெரிசல்.' : 'Every stop on the way, with predicted crowding at each station.'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-blue-400 group-hover:translate-x-1 transition-transform shrink-0" />
              </div>
            </button>
          )}

          {/* 6. Network crowding chart */}
          <LineStatusChart currentStop={currentStop} onSelectStation={onSelectStation} language={language} />

          {/* 7. Departure board */}
          <section className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xs" aria-label="Next trains">
            <div className="flex items-center justify-between mb-4 gap-2">
              <div>
                <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">{isTa ? 'புறப்பாட்டுப் பலகை' : 'Departure board'}</h3>
                <p className="text-sm font-bold text-slate-900 mt-0.5">
                  {isTa ? `${currentStop.short} இலிருந்து அடுத்த 20 நிமிட ரயில்கள்` : `All trains from ${currentStop.short} in the next 20 min`}
                </p>
              </div>
            </div>
            {board.length === 0 ? (
              <p className="text-xs text-slate-500">{isTa ? 'அடுத்த 20 நிமிடங்களில் ரயில்கள் இல்லை.' : 'No trains in the next 20 minutes.'}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {board.map(b => (
                  <li key={b.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono font-black text-slate-900 w-16 shrink-0">{b.realArrivalTime?.replace(/ (AM|PM)/, '')}</span>
                      <span className={`w-2 h-2 rounded-full shrink-0 ${b.lineColor === 'green' ? 'bg-emerald-600' : 'bg-[#0066B2]'}`} />
                      <span className="truncate"><strong className="text-slate-900">{b.terminusName}</strong> <span className="text-slate-400 font-mono">{b.routeNumber}</span></span>
                    </div>
                    <span className="flex items-center gap-1.5 shrink-0 text-slate-600 font-semibold">
                      <span className={`w-2 h-2 rounded-full ${crowdDotClass(b.crowdLevel)}`} />
                      {b.crowdLevel} · {b.capacityPercentage}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
};
