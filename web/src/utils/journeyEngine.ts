/**
 * Turns timetable journeys (network.ts) + ML crowd forecasts (crowdModel.ts)
 * into the train cards and journey options shown in the app.
 *
 * Every number shown to a commuter comes from one of three places:
 *   - official CMRL timetable rules and fare chart (network.json)
 *   - the trained crowd model (platform crowd at a station and time)
 *   - the documented train-load heuristic in network.ts (direction, position, frequency)
 */
import { BusTransit, CrowdLevel, JourneyOption, JourneyOptionType, Language, MetroLineType } from '../types';
import {
  Journey, TrainRun, planJourneys, departuresFrom, estimateTrainLoad, loadLabel, formatClock,
  stationShort, stationName, timeAt, isServiceOpen, STATION_BY_ID, stationPath,
} from './network';
import { forecast } from './crowdModel';
import { platformsFor } from './stationPlatforms';

export interface PlannedTrain extends BusTransit {
  departMinute: number;
  arriveMinute: number;
  boardStationId: string;
  terminusName: string;
  coachLoads: [number, number, number, number];
  platformLoadPct: number;
  platformLevel: 'Low' | 'Moderate' | 'High';
  transfers: number;
  transferAt?: string;
  transferWaitMinutes?: number;
  /** Every change station, in order (Yellow Line trips to the Blue Line need two). */
  transferIds: string[];
  /** The train after the first change (same as laterLegs[0]). */
  secondLeg?: LaterLeg;
  /** Every train after the first, in order. */
  laterLegs: LaterLeg[];
  /** Platform number(s) to board from (CMRL station pages); empty when unknown. */
  boardPlatforms: number[];
  stopsCount: number;
  stationIds: string[];
  tokenFare: number;
  cardFare: number;
}

export interface LaterLeg {
  runNumber: string;
  towards: string;
  line: TrainRun['line'];
  /** Station where this train is boarded. */
  fromId: string;
  depart: number;
  arrive: number;
  /** Minutes between arriving on the previous train and this one leaving (walk + wait). */
  waitMinutes: number;
  loadPct: number;
  platforms: number[];
}

/** "Central", "Vadapalani and Central" */
export function changeList(ids: string[], lang: Language = 'en'): string {
  const names = ids.map(stationShort);
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} ${lang === 'ta' ? 'மற்றும்' : 'and'} ${names[names.length - 1]}`;
}

export interface TripPlan {
  status: 'ok' | 'closed' | 'same_station' | 'unknown_station' | 'no_trains';
  trains: PlannedTrain[];
  options: JourneyOption[];
}

const LEVEL_TA: Record<string, string> = { Low: 'குறைவு', Moderate: 'மிதமானது', High: 'அதிகம்' };

const COACH_NAMES = ['Coach 1 (front, women only)', 'Coach 2', 'Coach 3', 'Coach 4 (rear)'];
const COACH_NAMES_TA = ['பெட்டி 1 (முன், பெண்கள் மட்டும்)', 'பெட்டி 2', 'பெட்டி 3', 'பெட்டி 4 (பின்)'];

function lineType(run: TrainRun): MetroLineType {
  return run.line === 'blue' ? 'Blue Line' : run.line === 'yellow' ? 'Yellow Line' : 'Green Line';
}

/** Where the train is according to the timetable at `minute`. */
function scheduledPosition(run: TrainRun, minute: number): string {
  if (minute < run.originDeparture) return `Waiting to leave ${stationShort(run.originId)}`;
  for (let i = run.stops.length - 1; i >= 0; i--) {
    const t = timeAt(run, run.stops[i])!;
    if (t <= minute) {
      if (t === minute || i === run.stops.length - 1) return `At ${stationShort(run.stops[i])}`;
      return `Between ${stationShort(run.stops[i])} and ${stationShort(run.stops[i + 1])}`;
    }
  }
  return `At ${stationShort(run.originId)}`;
}

/** Recommend a general coach (coach 1 is reserved for women on CMRL). */
export function coachAdvice(coaches: number[], lang: Language = 'en'): { index: number; text: string } {
  let best = 1;
  for (let i = 2; i < 4; i++) if (coaches[i] < coaches[best]) best = i;
  const middle = (coaches[1] + coaches[2]) / 2;
  const lighter = Math.round(middle - coaches[best]);
  const names = lang === 'ta' ? COACH_NAMES_TA : COACH_NAMES;
  if (lighter < 5) {
    return { index: best, text: lang === 'ta' ? 'எல்லா பெட்டிகளும் ஒரே அளவு நெரிசல்' : 'Load is even across coaches' };
  }
  return {
    index: best,
    text: lang === 'ta'
      ? `${names[best]} - நடு பெட்டிகளை விட ${lighter}% குறைவு`
      : `${names[best]}: about ${lighter}% lighter than the middle coaches`,
  };
}

function trainFromJourney(j: Journey, now: number, dayIndex: number, destId: string, lang: Language = 'en'): PlannedTrain {
  const isTa = lang === 'ta';
  const legLoads = j.legs.map(leg => {
    const f = forecast(leg.fromId, dayIndex, leg.depart);
    return { f, est: estimateTrainLoad(leg.run, leg.fromId, { platformLoadPct: f.loadPct, dayIndex, minute: leg.depart }) };
  });
  const first = j.legs[0];
  const { f, est } = legLoads[0];
  const worst = Math.max(...legLoads.map(l => l.est.loadPct));
  const level = loadLabel(worst) as CrowdLevel;
  const advice = coachAdvice(est.coaches, lang);
  const later = j.legs.slice(1);

  const factors: BusTransit['factors'] = [
    {
      label: isTa ? 'நடைமேடை நெரிசல் கணிப்பு (ML)' : 'ML platform forecast',
      impact: f.level === 'Low' ? 'positive' : f.level === 'Moderate' ? 'neutral' : 'negative',
      detail: isTa
        ? `${formatClock(first.depart)} க்கு ${stationShort(first.fromId)} நடைமேடை: ${LEVEL_TA[f.level]} (~${f.loadPct}% நெரிசல், ${f.confidence}% நம்பிக்கை)`
        : `${stationShort(first.fromId)} platform predicted ${f.level} (~${f.loadPct}% load, ${f.confidence}% confidence) at ${formatClock(first.depart)}`,
      points: f.loadPct,
    },
    ...est.factors.map(x => ({
      label: isTa ? x.labelTa : x.label,
      impact: (x.effectPct < 0 ? 'positive' : x.effectPct > 0 ? 'negative' : 'neutral') as 'positive' | 'neutral' | 'negative',
      detail: isTa ? x.detailTa : x.detail,
      points: x.effectPct,
    })),
  ];
  const ORDINAL = ['', 'Second', 'Third', 'Fourth'];
  const ORDINAL_TA = ['', 'இரண்டாவது', 'மூன்றாவது', 'நான்காவது'];
  later.forEach((leg, k) => {
    const l2 = legLoads[k + 1].est.loadPct;
    factors.push({
      label: isTa ? `${stationShort(leg.fromId)} இல் மாற்றம்` : `Change at ${stationShort(leg.fromId)}`,
      impact: l2 > est.loadPct ? 'negative' : 'neutral',
      detail: isTa
        ? `${stationShort(leg.run.terminusId)} நோக்கிய ${ORDINAL_TA[k + 1]} ரயில் ${leg.run.runNumber}: ~${l2}% நெரிசல்`
        : `${ORDINAL[k + 1]} train ${leg.run.runNumber} towards ${stationShort(leg.run.terminusId)} is estimated at ${l2}% load`,
      points: l2 - est.loadPct,
    });
  });
  const laterLegs: LaterLeg[] = later.map((leg, k) => ({
    runNumber: leg.run.runNumber, towards: stationShort(leg.run.terminusId), line: leg.run.line, fromId: leg.fromId,
    depart: leg.depart, arrive: leg.arrive, waitMinutes: leg.depart - j.legs[k].arrive, loadPct: legLoads[k + 1].est.loadPct,
    platforms: platformsFor(leg.fromId, leg.stationIds[1], leg.run.line).map(p => p.number),
  }));

  return {
    id: j.key,
    routeNumber: first.run.runNumber,
    name: `${lineType(first.run)} towards ${stationShort(first.run.terminusId)}`,
    lineType: lineType(first.run),
    lineColor: first.run.line,
    destination: stationName(destId),
    currentLocation: scheduledPosition(first.run, now),
    nextStop: stationName(first.fromId),
    arrivalMinutes: Math.max(0, first.depart - now),
    realArrivalTime: formatClock(first.depart),
    boardingProbability: Math.min(...legLoads.map(l => l.est.boardingProbability)),
    crowdLevel: level,
    capacityPercentage: worst,
    seatsAvailable: est.seatsFree,
    totalCapacity: 160,
    historicalSuccessRate: est.boardingProbability,
    confidenceScore: f.confidence,
    isRecommended: false,
    coachReason: advice.text,
    fare: `₹${j.fare.token}`,
    acStatus: 'Full AC',
    doorsCount: 4,
    platformNumber: `Towards ${stationShort(first.run.terminusId)}`,
    wheelchairAccessible: true,
    crowdBreakdown: { front: est.coaches[0], middle: Math.round((est.coaches[1] + est.coaches[2]) / 2), rear: est.coaches[3] },
    coachBreakdown: { front: est.coaches[0], middle: Math.round((est.coaches[1] + est.coaches[2]) / 2), rear: est.coaches[3] },
    factors,
    departMinute: first.depart,
    arriveMinute: j.arrive,
    boardStationId: first.fromId,
    terminusName: stationShort(first.run.terminusId),
    coachLoads: est.coaches,
    platformLoadPct: f.loadPct,
    platformLevel: f.level,
    transfers: j.transfers,
    transferAt: j.transferAt,
    transferWaitMinutes: laterLegs[0]?.waitMinutes,
    transferIds: j.transferIds,
    secondLeg: laterLegs[0],
    laterLegs,
    boardPlatforms: platformsFor(first.fromId, first.stationIds[1], first.run.line).map(p => p.number),
    stopsCount: j.stopsCount,
    stationIds: j.stationIds,
    tokenFare: j.fare.token,
    cardFare: j.fare.card,
  };
}

const OPTION_TEXT: Record<JourneyOptionType, { en: string; ta: string; badgeEn: string; badgeTa: string }> = {
  fastest: { en: 'Fastest', ta: 'அதிவேகம்', badgeEn: 'Arrives first', badgeTa: 'முதலில் சேரும்' },
  least_crowded: { en: 'Least crowded', ta: 'குறைந்த நெரிசல்', badgeEn: 'Most room', badgeTa: 'அதிக இடம்' },
  fewest_transfers: { en: 'Fewest changes', ta: 'குறைந்த மாற்றங்கள்', badgeEn: 'Simplest', badgeTa: 'எளிமையானது' },
};

/**
 * Plan a trip and pick the fastest / least crowded / fewest-change options (merged when identical).
 * `walkMinutes` is how long the commuter needs to reach the platform: trains leaving before
 * minute + walkMinutes cannot be caught and are not offered.
 */
export function planTrip(originId: string, destId: string, dayIndex: number, minute: number,
  lang: Language = 'en', walkMinutes = 0): TripPlan {
  if (!STATION_BY_ID.has(originId) || !STATION_BY_ID.has(destId)) return { status: 'unknown_station', trains: [], options: [] };
  if (originId === destId) return { status: 'same_station', trains: [], options: [] };
  if (!isServiceOpen(minute)) return { status: 'closed', trains: [], options: [] };

  const ready = minute + Math.max(0, walkMinutes);
  const journeys = planJourneys(originId, destId, dayIndex, ready, 60);
  if (!journeys.length) return { status: 'no_trains', trains: [], options: [] };
  const trains = journeys.map(j => trainFromJourney(j, minute, dayIndex, destId, lang));

  // Only consider trains leaving within 25 minutes of reaching the platform when looking for a quieter one
  const soon = trains.filter(t => t.departMinute <= ready + 25);
  const pool = soon.length ? soon : trains;
  const fastest = [...pool].sort((a, b) => a.arriveMinute - b.arriveMinute)[0];
  const leastCrowded = [...pool].sort((a, b) => a.capacityPercentage - b.capacityPercentage
    || a.arriveMinute - b.arriveMinute)[0];
  const fewest = [...pool].sort((a, b) => a.transfers - b.transfers || a.arriveMinute - b.arriveMinute)[0];

  const picks: [JourneyOptionType, PlannedTrain][] = [
    ['fastest', fastest], ['least_crowded', leastCrowded], ['fewest_transfers', fewest],
  ];
  const grouped = new Map<string, { train: PlannedTrain; types: JourneyOptionType[] }>();
  for (const [type, train] of picks) {
    const g = grouped.get(train.id);
    if (g) g.types.push(type);
    else grouped.set(train.id, { train, types: [type] });
  }

  const options: JourneyOption[] = [...grouped.values()].map(({ train, types }) => {
    const isTa = lang === 'ta';
    const title = types.map(t => (isTa ? OPTION_TEXT[t].ta : OPTION_TEXT[t].en)).join(' · ');
    const duration = train.arriveMinute - minute;
    const transferText = train.transfers === 0
      ? (isTa ? 'நேரடி ரயில், மாற்றம் இல்லை' : 'Direct train, no change')
      : (isTa ? `${changeList(train.transferIds, lang)} இல் ${train.transfers} மாற்றம்`
        : `${train.transfers} change${train.transfers > 1 ? 's' : ''} at ${changeList(train.transferIds)}`);
    return {
      type: types[0],
      types,
      title,
      tamilTitle: types.map(t => OPTION_TEXT[t].ta).join(' · '),
      badge: types.map(t => (isTa ? OPTION_TEXT[t].badgeTa : OPTION_TEXT[t].badgeEn)).join(' · '),
      durationMinutes: duration,
      durationFormatted: `${duration} min`,
      fare: `₹${train.tokenFare}`,
      singaraFare: `₹${train.cardFare}`,
      stopsCount: train.stopsCount,
      transferCount: train.transfers,
      transferStationName: train.transferIds.length ? train.transferIds.map(stationName).join(isTa ? ', ' : ' and ') : undefined,
      transferInstruction: transferText,
      train,
      crowdLevel: train.crowdLevel,
      boardingProbability: train.boardingProbability,
      coachRecommendation: coachAdvice(train.coachLoads, lang).text,
    };
  });
  const rec = recommendTrain(trains, lang);
  trains.forEach(t => { t.isRecommended = t.id === rec?.train.id; });
  return { status: 'ok', trains, options };
}

/** All trains calling at a station soon (both directions), for the departure board. */
export function departureBoard(stationId: string, dayIndex: number, minute: number, horizon = 20): PlannedTrain[] {
  if (!isServiceOpen(minute)) return [];
  return departuresFrom(stationId, dayIndex, minute, horizon).slice(0, 8).map(c => {
    const j: Journey = {
      key: c.run.key, depart: c.boardAt, arrive: c.arriveAt, transfers: 0, transferIds: [],
      legs: [{ run: c.run, fromId: stationId, toId: c.run.terminusId, depart: c.boardAt, arrive: c.arriveAt,
        stationIds: c.run.stops.slice(c.run.stops.indexOf(stationId)) }],
      stationIds: c.run.stops.slice(c.run.stops.indexOf(stationId)),
      stopsCount: c.run.stops.length - 1 - c.run.stops.indexOf(stationId),
      fare: { token: 0, card: 0 },
    };
    return trainFromJourney(j, minute, dayIndex, c.run.terminusId);
  });
}

/** Map route between two stations (independent of time). */
export function routeStations(originId: string, destId: string) {
  return stationPath(originId, destId);
}

/**
 * Recommendation rule (shown to the user):
 * take the earliest-arriving train unless another train leaving soon is at least
 * 15 points emptier and arrives no more than 8 minutes later.
 */
export function recommendTrain(trains: PlannedTrain[], lang: Language = 'en'): { train: PlannedTrain; reason: string; vs?: PlannedTrain } | null {
  if (!trains.length) return null;
  const isTa = lang === 'ta';
  const fastest = [...trains].sort((a, b) => a.arriveMinute - b.arriveMinute)[0];
  const quieter = trains
    .filter(t => t.arriveMinute - fastest.arriveMinute <= 8 && fastest.capacityPercentage - t.capacityPercentage >= 15)
    .sort((a, b) => a.capacityPercentage - b.capacityPercentage)[0];
  if (quieter) {
    const pts = fastest.capacityPercentage - quieter.capacityPercentage;
    const later = quieter.arriveMinute - fastest.arriveMinute;
    return {
      train: quieter, vs: fastest,
      reason: isTa
        ? `${fastest.routeNumber} ஐ விட ${pts} புள்ளிகள் குறைவான நெரிசல் (${quieter.capacityPercentage}% vs ${fastest.capacityPercentage}%) என கணிக்கப்படுகிறது; ${later} நிமிடம் மட்டுமே தாமதமாகச் சேரும்.`
        : `It is predicted to be ${pts} points emptier than ${fastest.routeNumber} (${quieter.capacityPercentage}% vs ${fastest.capacityPercentage}%) and arrives only ${later} min later.`,
    };
  }
  const next = trains.filter(t => t.id !== fastest.id).sort((a, b) => a.arriveMinute - b.arriveMinute)[0];
  if (!next) {
    return { train: fastest, reason: isTa ? 'அடுத்த ஒரு மணி நேரத்தில் இது ஒன்றே ரயில்.' : 'It is the only train in the next hour.' };
  }
  const loadDiff = next.capacityPercentage - fastest.capacityPercentage;
  const gap = next.arriveMinute - fastest.arriveMinute;
  const compare = isTa
    ? (Math.abs(loadDiff) < 5 ? 'ஏறக்குறைய அதே நெரிசல்' : loadDiff > 0 ? `${loadDiff} புள்ளிகள் அதிக நெரிசல்` : `${-loadDiff} புள்ளிகள் மட்டுமே குறைவான நெரிசல்`)
    : (Math.abs(loadDiff) < 5 ? 'about as crowded' : loadDiff > 0 ? `${loadDiff} points more crowded` : `only ${-loadDiff} points emptier`);
  return {
    train: fastest, vs: next,
    reason: isTa
      ? `இது முதலில் சேரும் (${formatClock(fastest.arriveMinute)}). அடுத்த ரயில் ${next.routeNumber} ${gap} நிமிடம் தாமதமாகச் சேரும், ${compare} என கணிப்பு; காத்திருப்பது பயனில்லை.`
      : `It arrives first (${formatClock(fastest.arriveMinute)}). The next option, ${next.routeNumber}, arrives ${gap} min later and is predicted ${compare}, which is not worth the wait.`,
  };
}
