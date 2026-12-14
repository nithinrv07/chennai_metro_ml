import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { STATIONS, fareBetween, resolveStation, isPeakTime, directTrains } from '../src/utils/network';

import { forecast } from '../src/utils/crowdModel';
import { fetchMLHealth, submitTripFeedback } from '../src/utils/mlApi';
import { planTrip, recommendTrain } from '../src/utils/journeyEngine';
import { platformsFor, stationPlatforms } from '../src/utils/stationPlatforms';
import { getStationDetails, gatesFor } from '../src/utils/stationDetails';
import { LINES } from '../src/utils/network';

const WED = 2;
const SUN = 6;
const id = (q: string) => resolveStation(q)!.id;

test('network has all 51 stations including CMBT and the Yellow Line', () => {
  assert.equal(STATIONS.length, 51);
  assert.ok(resolveStation('CMBT'));
  assert.equal(LINES.yellow.length, 11);
  assert.deepEqual(resolveStation('Vadapalani')!.lines, ['green', 'yellow']);
});

test('Yellow Line: fares from the 2026 CMRL table and the published timetable', () => {
  assert.equal(fareBetween(id('Poonamallee Bypass'), id('Porur Junction')).token, 30);
  assert.equal(fareBetween(id('Poonamallee Bypass'), id('Vadapalani')).token, 40);
  // 07:00 to 21:00, every 10 min in the weekday peak, every 15 min on Sundays
  const peak = directTrains(id('Poonamallee Bypass'), id('Vadapalani'), WED, 9 * 60, 3);
  assert.deepEqual(peak.map(c => c.boardAt), [540, 550, 560]);
  assert.equal(peak[0].arriveAt - peak[0].boardAt, 31);
  assert.deepEqual(directTrains(id('Poonamallee Bypass'), id('Vadapalani'), SUN, 9 * 60, 2).map(c => c.boardAt), [540, 555]);
  assert.equal(directTrains(id('Porur Junction'), id('Vadapalani'), WED, 6 * 60, 1, 30).length, 0);
  assert.equal(directTrains(id('Vadapalani'), id('Porur Junction'), WED, 21 * 60 + 1, 1, 120).length, 0);
});

test('Yellow Line: journeys change at Vadapalani, and twice for the Blue Line', () => {
  const airport = planTrip(id('Poonamallee Bypass'), id('Airport'), WED, 9 * 60);
  assert.equal(airport.status, 'ok');
  assert.ok(airport.trains.every(t => t.transferIds[0] === 'stop-vadapalani'));
  const guindy = planTrip(id('Poonamallee Bypass'), id('Guindy'), WED, 9 * 60);
  assert.equal(guindy.status, 'ok');
  const t = guindy.trains[0];
  assert.deepEqual(t.transferIds, ['stop-vadapalani', 'stop-alandur']);
  assert.equal(t.laterLegs.length, 2);
  assert.ok(t.laterLegs.every(l => l.waitMinutes >= 4));
  assert.equal(t.stationIds[0], id('Poonamallee Bypass'));
  assert.equal(t.stationIds[t.stationIds.length - 1], id('Guindy'));
  assert.equal(planTrip(id('Porur Junction'), id('Guindy'), WED, 22 * 60 + 30).status, 'no_trains');
});

test('fares come from the official chart and are symmetric', () => {
  assert.equal(fareBetween(id('Guindy'), id('Central')).token, 30);
  assert.equal(fareBetween(id('Guindy'), id('Central')).card, 24);
  for (const a of STATIONS) for (const b of STATIONS) {
    assert.equal(fareBetween(a.id, b.id).token, fareBetween(b.id, a.id).token);
  }
});

test('peak is derived from the time, not a client flag', () => {
  assert.equal(isPeakTime(WED, 9 * 60), true);
  assert.equal(isPeakTime(WED, 14 * 60), false);
  assert.equal(isPeakTime(SUN, 9 * 60), false);
});

test('crowd forecast changes with time of day', () => {
  const rush = forecast(id('Guindy'), WED, 9 * 60 + 30);
  const midday = forecast(id('Guindy'), WED, 14 * 60 + 30);
  assert.ok(rush.loadPct > midday.loadPct + 20, `${rush.loadPct} vs ${midday.loadPct}`);
});

test('compact snapshot decodes to valid probabilities for every station', () => {
  for (const s of STATIONS) {
    const f = forecast(s.id, WED, 8 * 60 + 15);
    const sum = f.probabilities.Low + f.probabilities.Moderate + f.probabilities.High;
    assert.ok(Math.abs(sum - 1) < 1e-6, `${s.id}: ${sum}`);
    assert.ok(f.confidence > 0, s.id);
  }
});

test('planner validates input', () => {
  assert.equal(planTrip(id('Guindy'), id('Guindy'), WED, 600).status, 'same_station');
  assert.equal(planTrip(id('Guindy'), 'stop-nowhere', WED, 600).status, 'unknown_station');
  assert.equal(planTrip(id('Guindy'), id('Central'), WED, 2 * 60).status, 'closed');
});

test('only trains going the right way are offered, with consistent stops and fare', () => {
  const plan = planTrip(id('Guindy'), id('Central'), WED, 9 * 60 + 28);
  assert.equal(plan.status, 'ok');
  assert.ok(plan.trains.length > 0);
  for (const t of plan.trains) {
    assert.equal(t.stationIds[0], id('Guindy'));
    assert.equal(t.stationIds[t.stationIds.length - 1], id('Central'));
    assert.equal(t.tokenFare, 30);
    assert.ok(t.departMinute >= 9 * 60 + 28 && t.arriveMinute > t.departMinute);
  }
  assert.equal(plan.trains[0].stopsCount, 9);
});

test('every station pair: trains start at the origin, end at the destination, and keep time order', () => {
  for (const a of STATIONS) for (const b of STATIONS) {
    if (a.id === b.id) continue;
    const plan = planTrip(a.id, b.id, WED, 12 * 60);
    assert.equal(plan.status, 'ok', `${a.short} -> ${b.short}`);
    assert.ok(plan.trains.length > 0, `${a.short} -> ${b.short}: no trains`);
    for (const t of plan.trains) {
      assert.equal(t.stationIds[0], a.id);
      assert.equal(t.stationIds[t.stationIds.length - 1], b.id);
      assert.ok(t.arriveMinute > t.departMinute, `${a.short} -> ${b.short}`);
      assert.equal(t.tokenFare, fareBetween(a.id, b.id).token);
    }
  }
});

test('options are not duplicated: one card per train', () => {
  const plan = planTrip(id('Vadapalani'), id('Airport'), WED, 10 * 60);
  const ids = plan.options.map(o => o.train.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('different train numbers and times at different times of day', () => {
  const a = planTrip(id('Guindy'), id('Central'), WED, 9 * 60).trains[0];
  const b = planTrip(id('Guindy'), id('Central'), WED, 15 * 60).trains[0];
  assert.notEqual(a.routeNumber, b.routeNumber);
});

test('last train of the night is offered', () => {
  const runs = directTrains(id('Airport'), id('Guindy'), WED, 22 * 60 + 55);
  assert.ok(runs.length > 0);
});

test('recommendation explains itself', () => {
  const plan = planTrip(id('Guindy'), id('Central'), WED, 9 * 60 + 28);
  const rec = recommendTrain(plan.trains)!;
  assert.ok(rec.train && rec.reason.length > 10);
});

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test('API helpers return null when the model service is down', async () => {
  globalThis.fetch = async () => new Response('Unavailable', { status: 503 });
  assert.equal(await fetchMLHealth(), null);
  assert.equal(await submitTripFeedback({ station_name: 'Guindy', actualCrowd: 'High', boardingSucceeded: true, seatSecured: false }), null);
});

test('walking time: trains you cannot reach are not offered', () => {
  const now = 9 * 60 + 28;
  const atPlatform = planTrip(id('Guindy'), id('Central'), WED, now, 'en', 0);
  const tenMinAway = planTrip(id('Guindy'), id('Central'), WED, now, 'en', 10);
  assert.ok(atPlatform.trains.some(t => t.departMinute < now + 10), 'expected a train within 10 min');
  assert.ok(tenMinAway.trains.length > 0);
  for (const t of tenMinAway.trains) assert.ok(t.departMinute >= now + 10, `${t.routeNumber} leaves ${t.departMinute}`);
  const rec = recommendTrain(tenMinAway.trains)!;
  assert.ok(rec.train.departMinute >= now + 10);
  assert.equal(tenMinAway.trains.filter(t => t.isRecommended).length, 1);
  assert.ok(tenMinAway.trains.find(t => t.isRecommended)!.id === rec.train.id);
});

test('Tamil: recommendation reason and estimate details are translated', () => {
  const plan = planTrip(id('Guindy'), id('Central'), WED, 9 * 60 + 28, 'ta');
  const rec = recommendTrain(plan.trains, 'ta')!;
  assert.match(rec.reason, /[஀-௿]/);
  for (const t of plan.trains) for (const f of t.factors) {
    assert.match(f.label, /[஀-௿]/, f.label);
    assert.match(f.detail, /[஀-௿]/, f.detail);
  }
});

test('station guide: every station has CMRL platforms and every direction maps to a platform', () => {
  for (const st of STATIONS) {
    assert.ok(stationPlatforms(st.id).length > 0, st.short);
    assert.ok(getStationDetails(st.id)!.gates.length > 0, st.short);
  }
  // CMRL's Vadapalani page only covers the Green Line; its Yellow Line platforms are not published yet
  const unpublished = new Set(['stop-vadapalani -> stop-porur-junction']);
  for (const ids of Object.values(LINES)) ids.forEach((sid, i) => {
    for (const next of [ids[i + 1], ids[i - 1]]) {
      if (next && !unpublished.has(`${sid} -> ${next}`)) assert.ok(platformsFor(sid, next).length > 0, `${sid} -> ${next}`);
    }
  });
  assert.deepEqual(platformsFor(id('Porur Junction'), id('Vadapalani')).map(p => p.number), [2]);
  assert.deepEqual(platformsFor(id('Porur Junction'), id('Porur Bypass')).map(p => p.number), [1]);
  assert.deepEqual(platformsFor(id('Guindy'), id('Little Mount')).map(p => p.number), [2]);
  assert.deepEqual(platformsFor(id('Guindy'), id('Alandur')).map(p => p.number), [1]);
  // Green Line trains running on to the Airport leave Alandur from the Green platform
  assert.deepEqual(platformsFor(id('Alandur'), id('Nanganallur Road'), 'green').map(p => p.number), [3]);
  assert.deepEqual(platformsFor(id('Alandur'), id('Nanganallur Road'), 'blue').map(p => p.number), [1]);
});

test('planned trains carry the boarding platform; gate search finds exits', () => {
  const plan = planTrip(id('Guindy'), id('Central'), WED, 9 * 60 + 28);
  for (const t of plan.trains) assert.deepEqual(t.boardPlatforms, [2]);
  assert.deepEqual(gatesFor(id('Guindy'), 'anna university').map(g => g.gate), ['A1']);
  assert.ok(gatesFor(id('Central'), 'hospital').length > 0);
  assert.equal(gatesFor(id('Central'), 'zzzz').length, 0);
});

import { feederRoutes, connectionsAt, nextDepartures, busesAfterArrival } from '../src/utils/busConnections';
import { STATION_BY_ID as STATIONS_MAP } from '../src/utils/network';
import busData from '../src/data/busConnections.json';

test('bus connections: every feeder route and connection belongs to a known station', () => {
  for (const r of (busData as any).feeder) assert.ok(STATIONS_MAP.has(r.stationId), r.route);
  for (const sid of Object.keys((busData as any).connections)) assert.ok(STATIONS_MAP.has(sid), sid);
  const guindy = feederRoutes('stop-guindy');
  assert.deepEqual(guindy.map(r => r.route), ['S97']);
  assert.ok(guindy[0].departures!.length > 10);
  assert.ok(connectionsAt('stop-washermanpet').length >= 2, 'merged cell split into separate places');
});

test('bus connections: departures are sorted and next-bus logic respects the arrival time', () => {
  for (const r of (busData as any).feeder) {
    const d: number[] = r.departures ?? [];
    assert.deepEqual(d, [...d].sort((a, b) => a - b), r.route);
  }
  const s97 = feederRoutes('stop-guindy')[0];
  const first = s97.departures![0];
  assert.equal(nextDepartures(s97, first)[0], first);
  assert.ok(nextDepartures(s97, first + 1).every(t => t > first));
  assert.deepEqual(nextDepartures(s97, 24 * 60), []);
  const after = busesAfterArrival('stop-alandur', 9 * 60);
  assert.ok(after.length > 0 && after.every(b => b.depart >= 9 * 60 + 3));
  assert.ok(after.every((b, i) => i === 0 || after[i - 1].depart <= b.depart));
  assert.deepEqual(busesAfterArrival('stop-lic', 9 * 60), []);
});
