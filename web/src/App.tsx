/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import { useScrollReveal } from './utils/useScrollReveal';
import { Navbar } from './components/Navbar';
import type { GuideMode } from './components/StationGuide';
import { BottomNav, NavTab } from './components/BottomNav';
import { HomeDashboard } from './components/HomeDashboard';
import { LiveTrackingModal } from './components/LiveTrackingModal';
import { TripCompletedModal } from './components/TripCompletedModal';
import { ProfileModal } from './components/ProfileModal';
import { TimeControllerModal } from './components/TimeControllerModal';
import { StationSelectModal } from './components/StationSelectModal';
import { ALL_METRO_STATIONS, INITIAL_PROFILE, stopById } from './data/transitData';
import { UserProfile, RouteStop, Language } from './types';
import { fetchMLHealth, MLHealthResponse } from './utils/mlApi';
import { refreshFromApi, ModelSource } from './utils/crowdModel';
import { planTrip, PlannedTrain } from './utils/journeyEngine';
import { resolveStation, dayIndexOf } from './utils/network';
import { TimeMode, DayOfWeek, formatTime12h, evaluatePeakStatus, chennaiNow } from './utils/timeManager';
import { ClockContext } from './clock';

// Heavy screens are loaded on demand to keep the first load small
const MetroNetworkMap = lazy(() => import('./components/MetroNetworkMap').then(m => ({ default: m.MetroNetworkMap })));
const MLDiagnosticsModal = lazy(() => import('./components/MLDiagnosticsModal').then(m => ({ default: m.MLDiagnosticsModal })));
const TrainDetailSheet = lazy(() => import('./components/TrainDetailSheet').then(m => ({ default: m.TrainDetailSheet })));
const StationGuide = lazy(() => import('./components/StationGuide'));
const CrowdDNA = lazy(() => import('./components/CrowdDNA').then(m => ({ default: m.CrowdDNA })));

/** Skeleton cards while a tab's code loads. */
const ViewLoader: React.FC<{ label: string }> = ({ label }) => (
  <div className="grid gap-4 lg:grid-cols-2" role="status" aria-label={label}>
    {[0, 1].map(i => (
      <div key={i} className="bg-white border border-slate-200 rounded-3xl p-5 space-y-3">
        <div className="skeleton h-4 w-1/3 rounded-lg" />
        <div className="skeleton h-7 w-2/3 rounded-lg" />
        <div className="skeleton h-40 w-full rounded-2xl" />
      </div>
    ))}
    <span className="sr-only">{label}…</span>
  </div>
);

/** Bottom sheet shown while a lazily loaded dialog (station guide, train details) downloads. */
const SheetLoader: React.FC<{ label: string }> = ({ label }) => (
  <div className="fixed inset-0 z-[60] bg-black/30 flex items-end sm:items-center justify-center sm:p-4" role="status" aria-label={label}>
    <div className="animate-sheet-in bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 space-y-4">
      <div className="flex items-center gap-3">
        <span className="relative w-10 h-10 shrink-0" aria-hidden>
          <span className="absolute inset-0 rounded-full border-4 border-slate-100" />
          <span className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#0066B2] border-r-emerald-600 border-b-[#F2B705] animate-spin-slow" />
        </span>
        <div className="flex-1 space-y-2">
          <div className="skeleton h-3 w-1/3 rounded" />
          <div className="skeleton h-5 w-2/3 rounded-lg" />
        </div>
      </div>
      <div className="skeleton h-24 w-full rounded-2xl" />
      <div className="grid grid-cols-2 gap-2">
        <div className="skeleton h-16 rounded-2xl" />
        <div className="skeleton h-16 rounded-2xl" />
      </div>
      <span className="sr-only">{label}…</span>
    </div>
  </div>
);

const STORAGE_KEY = 'cmrl-ai:v2';

interface Saved { originId?: string; destinationId?: string; profile?: UserProfile; language?: Language }

function loadSaved(): Saved {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Saved;
  } catch {
    return {};
  }
}

export default function App() {
  const saved = useMemo(loadSaved, []);
  const [activeTab, setActiveTab] = useState<NavTab>('plan');
  const mainRef = useRef<HTMLElement>(null);
  useScrollReveal(mainRef, activeTab);
  const [language, setLanguage] = useState<Language>(saved.language ?? 'en');
  const [currentStop, setCurrentStop] = useState<RouteStop>(
    stopById(saved.originId ?? '') ?? stopById('stop-guindy') ?? ALL_METRO_STATIONS[0]);
  const [selectedDestination, setSelectedDestination] = useState<string>(
    stopById(saved.destinationId ?? '')?.name ?? 'Puratchi Thalaivar Dr. M.G.R Central');
  const [profile, setProfile] = useState<UserProfile>({ ...INITIAL_PROFILE, ...saved.profile });
  const [detailTrainId, setDetailTrainId] = useState<string | null>(null);
  const [pickerMode, setPickerMode] = useState<'from' | 'to' | null>(null);
  const [guide, setGuide] = useState<{ stationId: string; mode: GuideMode; platforms?: number[]; atMinute?: number } | null>(null);
  const openGuide = (stationId: string, mode: GuideMode, platforms?: number[], atMinute?: number) => setGuide({ stationId, mode, platforms, atMinute });

  // Crowd model: live API when reachable, otherwise the bundled snapshot of the same model
  const [modelSource, setModelSource] = useState<ModelSource>('bundled');
  const [modelVersion, setModelVersion] = useState(0);
  const [mlHealth, setMlHealth] = useState<MLHealthResponse | null>(null);

  const [activeTrackingBus, setActiveTrackingBus] = useState<PlannedTrain | null>(null);
  const [completedTripBus, setCompletedTripBus] = useState<PlannedTrain | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showTimeModal, setShowTimeModal] = useState(false);
  const [showMLModal, setShowMLModal] = useState(false);

  // Time: live Chennai clock, or a time the commuter picks to plan ahead
  const [timeMode, setTimeMode] = useState<TimeMode>('live');
  const [liveNow, setLiveNow] = useState(() => chennaiNow());
  const [customHours, setCustomHours] = useState(8);
  const [customMinutes, setCustomMinutes] = useState(45);
  const [customDay, setCustomDay] = useState<DayOfWeek>('Monday');

  useEffect(() => {
    if (timeMode !== 'live') return;
    const timer = setInterval(() => setLiveNow(chennaiNow()), 10_000);
    return () => clearInterval(timer);
  }, [timeMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      originId: currentStop.id,
      destinationId: resolveStation(selectedDestination)?.id,
      profile,
      language,
    } satisfies Saved));
  }, [currentStop, selectedDestination, profile, language]);

  const reloadModel = async () => {
    const health = await fetchMLHealth();
    const live = await refreshFromApi(health?.trained_at);
    setModelSource(live ? 'live' : 'bundled');
    setMlHealth(health);
    setModelVersion(v => v + 1);
  };

  useEffect(() => { reloadModel(); }, []);

  const isLive = timeMode === 'live';
  const activeHours = isLive ? liveNow.hours : customHours;
  const activeMinutes = isLive ? liveNow.minutes : customMinutes;
  const activeDay: DayOfWeek = isLive ? liveNow.day : customDay;
  const dayIndex = dayIndexOf(activeDay);
  const minuteOfDay = activeHours * 60 + activeMinutes;
  const { isPeak, peakLabel } = evaluatePeakStatus(activeHours, activeMinutes, activeDay);
  const simulatedTime = formatTime12h(activeHours, activeMinutes);

  const destinationId = resolveStation(selectedDestination)?.id ?? '';
  const walkMinutes = isLive ? profile.walkMinutes ?? 5 : 0;
  const tripPlan = useMemo(
    () => planTrip(currentStop.id, destinationId, dayIndex, minuteOfDay, language, walkMinutes),
    // modelVersion: recompute when fresh predictions arrive from the API
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentStop.id, destinationId, dayIndex, minuteOfDay, language, walkMinutes, modelVersion],
  );
  const detailTrain = tripPlan.trains.find(t => t.id === detailTrainId) ?? null;

  const handleSwap = () => {
    const dest = stopById(destinationId);
    if (!dest) return;
    setSelectedDestination(currentStop.name);
    setCurrentStop(dest);
  };

  const planMessage = tripPlan.status === 'same_station'
    ? (language === 'ta' ? 'புறப்படும் மற்றும் சேரும் நிலையம் ஒன்றே. வேறு நிலையத்தைத் தேர்ந்தெடுக்கவும்.' : 'Origin and destination are the same station. Pick a different destination.')
    : tripPlan.status === 'unknown_station'
    ? (language === 'ta' ? 'இந்த நிலையம் CMRL வலையமைப்பில் இல்லை.' : 'That station is not on the CMRL network.')
    : tripPlan.status === 'no_trains'
    ? (language === 'ta' ? 'இன்று இரவு இந்த வழியில் மேலும் ரயில்கள் இல்லை.' : 'No more trains on this route tonight. Service restarts at 05:00.')
    : '';

  const handleSelectPreset = (mode: TimeMode, hours: number, minutes: number) => {
    setTimeMode(mode);
    setCustomHours(hours);
    setCustomMinutes(minutes);
    setCustomDay(liveNow.day);
  };

  const handleSetLiveClock = () => {
    setTimeMode('live');
    setLiveNow(chennaiNow());
  };

  const handleSetCustomTime = (hours: number, minutes: number, day: DayOfWeek) => {
    setTimeMode('custom');
    setCustomHours(hours);
    setCustomMinutes(minutes);
    setCustomDay(day);
  };

  const clock = useMemo(() => ({
    dayIndex, dayName: activeDay, minute: minuteOfDay, isLive, isPeak, timeLabel: simulatedTime, modelSource, modelVersion,
  }), [dayIndex, activeDay, minuteOfDay, isLive, isPeak, simulatedTime, modelSource, modelVersion]);

  return (
    <ClockContext.Provider value={clock}>
    <div className="min-h-screen bg-[#F4F7FA] text-slate-900 flex flex-col font-sans antialiased" lang={language === 'ta' ? 'ta' : 'en'}>
      <Navbar
        profileName={profile.name}
        language={language}
        onToggleLanguage={() => setLanguage(l => (l === 'en' ? 'ta' : 'en'))}
        onOpenProfile={() => setShowProfileModal(true)}
        onOpenMLModal={() => setShowMLModal(true)}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
      />

      <main ref={mainRef} className="flex-1 px-3 sm:px-6 py-4 w-full">
        {activeTab === 'plan' && (
          <div key="plan" className="animate-fade-up">
            <HomeDashboard
              plan={tripPlan}
              currentStop={currentStop}
              destination={selectedDestination}
              language={language}
              walkMinutes={walkMinutes}
              message={planMessage}
              onOpenFrom={() => setPickerMode('from')}
              onOpenTo={() => setPickerMode('to')}
              onSwap={handleSwap}
              onOpenTime={() => setShowTimeModal(true)}
              onOpenDetails={t => setDetailTrainId(t.id)}
              onStartTrip={t => setActiveTrackingBus(t)}
              onOpenMap={() => setActiveTab('map')}
              onOpenModelInfo={() => setShowMLModal(true)}
              onOpenGuide={openGuide}
            />
          </div>
        )}

        {activeTab === 'map' && (
          <div key="map" className="animate-fade-up max-w-2xl lg:max-w-6xl mx-auto">
            <Suspense fallback={<ViewLoader label="Loading the metro map" />}>
              <MetroNetworkMap
                currentStop={currentStop}
                destination={selectedDestination}
                plan={tripPlan}
                language={language}
                onSelectStation={st => setCurrentStop(st)}
                onSelectDestination={setSelectedDestination}
                onOpenGuide={id => openGuide(id, 'browse')}
              />
            </Suspense>
          </div>
        )}

        {activeTab === 'trends' && (
          <div key="trends" className="animate-fade-up max-w-2xl lg:max-w-6xl mx-auto">
            <Suspense fallback={<ViewLoader label="Loading crowd trends" />}>
              <CrowdDNA
                currentStop={currentStop}
                activeDayName={activeDay}
                language={language}
                onSelectTimeSlot={(h, m, d) => { handleSetCustomTime(h, m, d); setActiveTab('plan'); }}
                onOpenStationModal={() => setPickerMode('from')}
              />
            </Suspense>
          </div>
        )}
      </main>

      <BottomNav activeTab={activeTab} onChangeTab={setActiveTab} language={language} />

      {detailTrain && (
        <Suspense fallback={<SheetLoader label="Loading train details" />}>
          <TrainDetailSheet
            plan={tripPlan}
            train={detailTrain}
            destination={selectedDestination}
            language={language}
            onClose={() => setDetailTrainId(null)}
            onStartTrip={t => { setDetailTrainId(null); setActiveTrackingBus(t); }}
            onOpenGuide={openGuide}
          />
        </Suspense>
      )}

      {guide && (
        <Suspense fallback={<SheetLoader label="Loading the station guide" />}>
          <StationGuide stationId={guide.stationId} mode={guide.mode} highlightPlatforms={guide.platforms} atMinute={guide.atMinute}
            language={language} onClose={() => setGuide(null)} />
        </Suspense>
      )}

      {activeTrackingBus && (
        <LiveTrackingModal
          bus={activeTrackingBus}
          onClose={() => setActiveTrackingBus(null)}
          onTripCompleted={() => {
            setCompletedTripBus(activeTrackingBus);
            setActiveTrackingBus(null);
          }}
        />
      )}

      {completedTripBus && (
        <TripCompletedModal
          bus={completedTripBus}
          profile={profile}
          onClose={() => setCompletedTripBus(null)}
          onFeedbackSubmitted={setProfile}
        />
      )}

      {showProfileModal && (
        <ProfileModal
          profile={profile}
          onClose={() => setShowProfileModal(false)}
          onUpdateProfile={setProfile}
          onOpenCrowdDNA={() => {
            setShowProfileModal(false);
            setActiveTab('trends');
          }}
        />
      )}

      {showTimeModal && (
        <TimeControllerModal
          currentMode={timeMode}
          dayName={activeDay}
          hours={activeHours}
          minutes={activeMinutes}
          isPeak={isPeak}
          peakLabel={peakLabel}
          language={language}
          walkMinutes={profile.walkMinutes ?? 5}
          onChangeWalk={w => setProfile(p => ({ ...p, walkMinutes: w }))}
          onClose={() => setShowTimeModal(false)}
          onSelectPreset={handleSelectPreset}
          onSetLiveClock={handleSetLiveClock}
          onSetCustomTime={handleSetCustomTime}
        />
      )}

      {pickerMode && (
        <StationSelectModal
          mode={pickerMode}
          selectedId={pickerMode === 'from' ? currentStop.id : destinationId}
          language={language}
          onClose={() => setPickerMode(null)}
          onSelectStation={station => {
            if (pickerMode === 'from') setCurrentStop(station);
            else setSelectedDestination(station.name);
            setPickerMode(null);
          }}
        />
      )}

      {showMLModal && (
        <Suspense fallback={null}>
          <MLDiagnosticsModal
            isOpen={showMLModal}
            onClose={() => setShowMLModal(false)}
            currentStop={currentStop}
            health={mlHealth}
            onModelUpdated={reloadModel}
          />
        </Suspense>
      )}
    </div>
    </ClockContext.Provider>
  );
}
