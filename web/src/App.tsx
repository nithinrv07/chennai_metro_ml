/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, Suspense, lazy } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Navbar } from './components/Navbar';
import { BottomNav, NavTab } from './components/BottomNav';
import { SplashScreen } from './components/SplashScreen';
import { HomeDashboard } from './components/HomeDashboard';
import { LiveTrackingModal } from './components/LiveTrackingModal';
import { TripCompletedModal } from './components/TripCompletedModal';
import { ProfileModal } from './components/ProfileModal';
import { TimeControllerModal } from './components/TimeControllerModal';
import { StationSelectModal } from './components/StationSelectModal';
import { ALL_METRO_STATIONS, INITIAL_PROFILE, stopById } from './data/transitData';
import { UserProfile, RouteStop, Language, TelemetryDataSource } from './types';
import { fetchMLHealth, MLHealthResponse } from './utils/mlApi';
import { refreshFromApi, ModelSource } from './utils/crowdModel';
import { planTrip, PlannedTrain } from './utils/journeyEngine';
import { resolveStation, dayIndexOf } from './utils/network';
import { TimeMode, DayOfWeek, formatTime12h, evaluatePeakStatus, chennaiNow } from './utils/timeManager';
import { ClockContext } from './clock';
import { RefreshCw } from 'lucide-react';

// Heavy screens are loaded on demand to keep the first load small
const MetroNetworkMap = lazy(() => import('./components/MetroNetworkMap').then(m => ({ default: m.MetroNetworkMap })));
const MLDiagnosticsModal = lazy(() => import('./components/MLDiagnosticsModal').then(m => ({ default: m.MLDiagnosticsModal })));
const BoardingProbabilityEngine = lazy(() => import('./components/BoardingProbabilityEngine').then(m => ({ default: m.BoardingProbabilityEngine })));
const SmartCoach = lazy(() => import('./components/SmartCoach').then(m => ({ default: m.SmartCoach })));
const CrowdDNA = lazy(() => import('./components/CrowdDNA').then(m => ({ default: m.CrowdDNA })));

const ViewLoader: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex flex-col items-center justify-center py-20 px-4 space-y-3 bg-white/60 backdrop-blur-sm rounded-3xl border border-slate-200">
    <div className="w-10 h-10 rounded-2xl bg-blue-50 text-[#0066B2] flex items-center justify-center animate-spin">
      <RefreshCw className="w-5 h-5" />
    </div>
    <span className="text-xs font-bold text-slate-600">{label}...</span>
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
  const [showSplash, setShowSplash] = useState<boolean>(() => !sessionStorage.getItem('cmrl-ai:splash'));
  const [activeTab, setActiveTab] = useState<NavTab>('plan');
  const [language, setLanguage] = useState<Language>(saved.language ?? 'en');
  const [currentStop, setCurrentStop] = useState<RouteStop>(
    stopById(saved.originId ?? '') ?? stopById('stop-guindy') ?? ALL_METRO_STATIONS[0]);
  const [selectedDestination, setSelectedDestination] = useState<string>(
    stopById(saved.destinationId ?? '')?.name ?? 'Puratchi Thalaivar Dr. M.G.R Central');
  const [profile, setProfile] = useState<UserProfile>({ ...INITIAL_PROFILE, ...saved.profile });
  const [selectedTrainId, setSelectedTrainId] = useState<string | null>(null);

  // Crowd model: live API when reachable, otherwise the bundled snapshot of the same model
  const [modelSource, setModelSource] = useState<ModelSource>('bundled');
  const [modelVersion, setModelVersion] = useState(0);
  const [mlHealth, setMlHealth] = useState<MLHealthResponse | null>(null);

  const [activeTrackingBus, setActiveTrackingBus] = useState<PlannedTrain | null>(null);
  const [completedTripBus, setCompletedTripBus] = useState<PlannedTrain | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showTimeModal, setShowTimeModal] = useState(false);
  const [showStationModal, setShowStationModal] = useState(false);
  const [showMLModal, setShowMLModal] = useState(false);
  const [showSandboxModal, setShowSandboxModal] = useState(false);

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
    const [live, health] = await Promise.all([refreshFromApi(), fetchMLHealth()]);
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
  const tripPlan = useMemo(
    () => planTrip(currentStop.id, destinationId, dayIndex, minuteOfDay, language),
    // modelVersion: recompute when fresh predictions arrive from the API
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentStop.id, destinationId, dayIndex, minuteOfDay, language, modelVersion],
  );
  const buses = tripPlan.trains;
  const selectedTrain = buses.find(b => b.id === selectedTrainId) ?? buses[0] ?? null;

  const telemetrySource: TelemetryDataSource = tripPlan.status === 'closed'
    ? 'closed' : modelSource === 'live' ? 'predicted' : 'snapshot';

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
    <div className="min-h-screen bg-[#F4F7FA] text-[#1A1C1E] flex flex-col selection:bg-[#0066B2] selection:text-white font-sans antialiased">
      <AnimatePresence>
        {showSplash && <SplashScreen onComplete={() => { sessionStorage.setItem('cmrl-ai:splash', '1'); setShowSplash(false); }} />}
      </AnimatePresence>

      {!showSplash && (
        <>
          <Navbar
            profile={profile}
            currentStopName={currentStop.short}
            simulatedTime={simulatedTime}
            dayName={activeDay}
            isPeakHour={isPeak}
            peakLabel={peakLabel}
            isLiveClock={isLive}
            mlAccuracy={mlHealth?.accuracy_score}
            isModelLoaded={modelSource === 'live'}
            language={language}
            onToggleLanguage={() => setLanguage(l => (l === 'en' ? 'ta' : 'en'))}
            onOpenProfile={() => setShowProfileModal(true)}
            onOpenTimeModal={() => setShowTimeModal(true)}
            onOpenStationModal={() => setShowStationModal(true)}
            onOpenMLModal={() => setShowMLModal(true)}
          />

          <main className="flex-1 px-3 sm:px-6 lg:px-8 py-5 w-full">
            <AnimatePresence mode="wait">
              {activeTab === 'plan' && (
                <motion.div key="plan-tab" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.18 }}>
                  <HomeDashboard
                    plan={tripPlan}
                    selectedTrain={selectedTrain}
                    currentStop={currentStop}
                    selectedDestination={selectedDestination}
                    simulatedTime={simulatedTime}
                    dayName={activeDay}
                    isPeak={isPeak}
                    peakLabel={peakLabel}
                    isLiveClock={isLive}
                    language={language}
                    telemetrySource={telemetrySource}
                    errorMessage={planMessage}
                    onOpenTimeModal={() => setShowTimeModal(true)}
                    onOpenStationModal={() => setShowStationModal(true)}
                    onSelectStation={st => setCurrentStop(st)}
                    onSelectDestination={setSelectedDestination}
                    onSelectBus={bus => setSelectedTrainId(bus.id)}
                    onOpenBoardingEngine={busId => {
                      if (busId) setSelectedTrainId(busId);
                      setShowSandboxModal(true);
                    }}
                    onOpenMetroMap={() => setActiveTab('map')}
                    onStartTrip={bus => setActiveTrackingBus(bus)}
                    onResetToMorning={() => handleSetCustomTime(8, 45, activeDay)}
                  />
                </motion.div>
              )}

              {activeTab === 'map' && (
                <motion.div key="map-tab" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.18 }}>
                  <Suspense fallback={<ViewLoader label="Loading the metro map" />}>
                    <MetroNetworkMap
                      currentStop={currentStop}
                      destination={selectedDestination}
                      plan={tripPlan}
                      onSelectStation={st => setCurrentStop(st)}
                      onSelectDestination={setSelectedDestination}
                    />
                  </Suspense>
                </motion.div>
              )}

              {activeTab === 'mytrip' && (
                <motion.div key="mytrip-tab" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.18 }}>
                  <Suspense fallback={<ViewLoader label="Loading trip guidance" />}>
                    <SmartCoach
                      plan={tripPlan}
                      selectedTrain={selectedTrain}
                      currentStop={currentStop}
                      destination={selectedDestination}
                      language={language}
                      message={planMessage}
                      onSelectTrain={bus => setSelectedTrainId(bus.id)}
                      onStartTrip={bus => setActiveTrackingBus(bus)}
                      onOpenStationModal={() => setShowStationModal(true)}
                    />
                  </Suspense>
                </motion.div>
              )}

              {activeTab === 'trends' && (
                <motion.div key="trends-tab" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.18 }} className="space-y-6">
                  <Suspense fallback={<ViewLoader label="Loading crowd trends" />}>
                    <CrowdDNA
                      currentStop={currentStop}
                      activeDayName={activeDay}
                      language={language}
                      onSelectTimeSlot={(h, m, d) => handleSetCustomTime(h, m, d)}
                      onOpenStationModal={() => setShowStationModal(true)}
                    />
                  </Suspense>
                </motion.div>
              )}
            </AnimatePresence>
          </main>

          <BottomNav activeTab={activeTab} onChangeTab={setActiveTab} activeTripCount={activeTrackingBus ? 1 : 0} language={language} />
        </>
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
          onClose={() => setShowTimeModal(false)}
          onSelectPreset={handleSelectPreset}
          onSetLiveClock={handleSetLiveClock}
          onSetCustomTime={handleSetCustomTime}
        />
      )}

      {showStationModal && (
        <StationSelectModal
          currentStop={currentStop}
          onClose={() => setShowStationModal(false)}
          onSelectStation={station => {
            setCurrentStop(station);
            setShowStationModal(false);
          }}
        />
      )}

      {showMLModal && (
        <Suspense fallback={<div />}>
          <MLDiagnosticsModal
            isOpen={showMLModal}
            onClose={() => setShowMLModal(false)}
            currentStop={currentStop}
            health={mlHealth}
            onModelUpdated={reloadModel}
          />
        </Suspense>
      )}

      {showSandboxModal && selectedTrain && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto border border-slate-200 shadow-2xl relative">
            <button
              onClick={() => setShowSandboxModal(false)}
              className="absolute top-4 right-4 text-xs font-bold px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            >
              Close ✕
            </button>
            <Suspense fallback={<ViewLoader label="Loading" />}>
              <BoardingProbabilityEngine
                train={selectedTrain}
                trains={buses}
                onSelectTrain={bus => setSelectedTrainId(bus.id)}
                onStartTrip={bus => {
                  setShowSandboxModal(false);
                  setActiveTrackingBus(bus);
                }}
              />
            </Suspense>
          </div>
        </div>
      )}
    </div>
    </ClockContext.Provider>
  );
}
