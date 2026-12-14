import React, { useMemo } from 'react';
import { Accessibility, ArrowUpDown, MoveVertical, Ticket, TrainFront, DoorOpen, Bus, MapPinned, ArrowRight, Layers } from 'lucide-react';
import { Gate, LiftOrEscalator, isStepFree } from '../utils/stationDetails';
import { Platform, platformLabel } from '../utils/stationPlatforms';
import { lineStyle } from '../utils/lineStyle';
import { BUS_WORDS } from '../utils/busConnections';

/**
 * Schematic station map: the levels a passenger moves through and how they connect.
 * Built only from CMRL's station page (gates, platforms, lift and escalator list). CMRL does not
 * publish floor plans or whether a station is elevated or underground, so nothing here claims
 * positions, distances or up/down; it is a stack of levels in the order you pass through them.
 */

type LevelKey = 'street' | 'intermediate-upper' | 'concourse' | 'intermediate-lower' | 'platform';

const ENDPOINT: [RegExp, 'street' | 'concourse' | 'intermediate' | 'platform'][] = [
  [/platform|\bpl-|\bpf\b/i, 'platform'],
  [/mechanical|intermediate|intermidiate/i, 'intermediate'],
  [/concourse|concours|pd area|control room|\bscr\b/i, 'concourse'],
  [/street|subway|fob|bridge|parking|mrts/i, 'street'],
];

function endpoint(text: string) {
  return ENDPOINT.find(([re]) => re.test(text))?.[1];
}

/** "Street To Unpaid Concourse" -> ['street', 'concourse']; null when CMRL's text is unclear. */
function liftLevels(l: LiftOrEscalator): [string, string] | null {
  const parts = l.levels.split(/\s+to\s+/i);
  if (parts.length !== 2) return null;
  const a = endpoint(parts[0]);
  const b = endpoint(parts[1]);
  return a && b && a !== b ? [a, b] : null;
}

const OTHER_WAYS: [RegExp, string, string][] = [
  [/subway/i, 'Subway', 'சுரங்கப்பாதை'],
  [/\bfob\b/i, 'Foot overbridge', 'நடை மேம்பாலம்'],
  [/link ?bridge/i, 'Link bridge', 'இணைப்புப் பாலம்'],
  [/mrts/i, 'MRTS station', 'MRTS நிலையம்'],
  [/parking/i, 'Parking', 'வாகன நிறுத்தம்'],
];

interface StationMapProps {
  stationName: string;
  gates: Gate[];
  lifts: LiftOrEscalator[];
  platforms: Platform[];
  highlightPlatforms: number[];
  activeGate?: string;
  onSelectGate: (gate: string) => void;
  /** Direction of travel through the station: in (street to platform), out, or none. */
  flow: 'in' | 'out' | 'none';
  tr: (en: string, ta: string) => string;
}

export const StationMap: React.FC<StationMapProps> = ({ stationName, gates, lifts, platforms, highlightPlatforms, activeGate, onSelectGate, flow, tr }) => {
  const model = useMemo(() => {
    const pairs = lifts.map(l => ({ l, p: liftLevels(l) })).filter((x): x is { l: LiftOrEscalator; p: [string, string] } => x.p !== null);
    const hasIntermediate = pairs.some(({ p }) => p.includes('intermediate'));
    // An intermediate level reached from the street sits above the concourse; otherwise it sits
    // between the concourse and the platforms (e.g. Guindy's "Mechanical" level).
    const upper = pairs.some(({ p }) => p.includes('intermediate') && p.includes('street'));
    const levels: LevelKey[] = ['street'];
    if (hasIntermediate && upper) levels.push('intermediate-upper');
    levels.push('concourse');
    if (hasIntermediate && !upper) levels.push('intermediate-lower');
    levels.push('platform');
    const rank = (e: string) => levels.findIndex(k => k === e || k.startsWith(e));
    // Count every lift/escalator that passes through each gap between two adjacent levels
    const gaps = levels.slice(1).map((_, i) => {
      const spanning = pairs.filter(({ p }) => Math.min(rank(p[0]), rank(p[1])) <= i && Math.max(rank(p[0]), rank(p[1])) >= i + 1);
      return {
        lifts: spanning.filter(({ l }) => /^lift/i.test(l.name)).length,
        escalators: spanning.filter(({ l }) => /^escalator/i.test(l.name)).length,
      };
    });
    const others = OTHER_WAYS.filter(([re]) => lifts.some(l => re.test(l.levels)));
    return { levels, gaps, others };
  }, [lifts]);

  const stairs = gates.some(g => g.access.stairs);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${stationName}, Chennai`)}`;

  const levelTitle: Record<LevelKey, [string, string, React.ReactNode]> = {
    street: [tr('Street: entrances', 'தெரு: நுழைவாயில்கள்'), 'G', <DoorOpen className="w-4 h-4" aria-hidden />],
    'intermediate-upper': [tr('Intermediate level', 'இடைநிலை தளம்'), 'I', <Layers className="w-4 h-4" aria-hidden />],
    concourse: [tr('Concourse', 'தளம்'), 'C', <Ticket className="w-4 h-4" aria-hidden />],
    'intermediate-lower': [tr('Intermediate level', 'இடைநிலை தளம்'), 'I', <Layers className="w-4 h-4" aria-hidden />],
    platform: [tr('Platforms', 'நடைமேடைகள்'), 'P', <TrainFront className="w-4 h-4" aria-hidden />],
  };

  const body = (key: LevelKey) => {
    if (key === 'street') {
      return (
        <div className="space-y-2">
          {gates.length > 0 ? (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr('Gates on the map', 'வரைபடத்தில் வாயில்கள்')}>
              {gates.map(g => {
                const active = g.gate === activeGate;
                const bus = g.landmarks.some(l => BUS_WORDS.test(l));
                return (
                  <button key={g.gate} type="button" onClick={() => onSelectGate(g.gate)} aria-pressed={active}
                    aria-label={tr(`Gate ${g.gate}${isStepFree(g) ? ', step-free' : ''}${bus ? ', bus stop nearby' : ''}`, `வாயில் ${g.gate}`)}
                    className={`relative min-w-11 min-h-11 px-2.5 rounded-xl border-2 text-sm font-extrabold flex items-center gap-1 cursor-pointer transition-[transform,background-color,border-color] duration-150 active:scale-95
                      ${active ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-300 text-slate-900 hover:border-slate-500'}`}>
                    {g.gate}
                    {isStepFree(g) && <Accessibility className="w-3.5 h-3.5" aria-hidden />}
                    {bus && <Bus className="w-3.5 h-3.5" aria-hidden />}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-600">{tr('CMRL lists no gates for this station.', 'இந்த நிலையத்திற்கு வாயில் பட்டியல் இல்லை.')}</p>
          )}
          {model.others.length > 0 && (
            <p className="text-xs text-slate-700">
              <span className="font-bold">{tr('Also reached by', 'மேலும்')}:</span> {model.others.map(([, en, ta]) => tr(en, ta)).join(', ')}
            </p>
          )}
        </div>
      );
    }
    if (key === 'concourse') {
      return (
        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-0 rounded-xl overflow-hidden border border-slate-200 text-xs">
          <div className="bg-slate-50 px-2.5 py-2">
            <p className="font-extrabold text-slate-900">{tr('Unpaid area', 'கட்டணமில்லா பகுதி')}</p>
            <p className="text-slate-600">{tr('Tickets, QR, card top-up', 'டிக்கெட், QR, கார்டு')}</p>
          </div>
          <div className="relative w-12 flex flex-col items-center justify-center bg-white border-x border-dashed border-slate-400" aria-label={tr('Fare gates', 'கட்டண வாயில்கள்')}>
            <Ticket className="w-4 h-4 text-slate-700" aria-hidden />
            <span className="text-xs leading-tight font-bold text-slate-700 text-center">{tr('Fare gates', 'கட்டண வாயில்')}</span>
          </div>
          <div className="bg-blue-50/60 px-2.5 py-2">
            <p className="font-extrabold text-slate-900">{tr('Paid area', 'கட்டணப் பகுதி')}</p>
            <p className="text-slate-600">{tr('Way to the platforms', 'நடைமேடைக்கு வழி')}</p>
          </div>
        </div>
      );
    }
    if (key === 'platform') {
      if (!platforms.length) return <p className="text-xs text-slate-600">{tr('No platform information published.', 'நடைமேடை தகவல் இல்லை.')}</p>;
      return (
        <ul className="grid grid-cols-2 gap-1.5">
          {platforms.map(p => {
            const st = lineStyle(p.line);
            const yours = highlightPlatforms.includes(p.number);
            return (
              <li key={`${p.line}-${p.number}`} className={`relative rounded-xl border-2 pl-3 pr-2 py-1.5 overflow-hidden ${yours ? 'border-amber-400 bg-amber-50' : st.soft}`}>
                <span className={`absolute left-0 top-0 bottom-0 w-1.5 ${st.bar}`} aria-hidden />
                <p className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                  <span className="font-mono">{p.number}</span>
                  {yours && <span className="relative inline-block w-2 h-2 rounded-full bg-amber-500 text-amber-500 soft-ping" aria-hidden />}
                  {yours && <span className="text-xs font-extrabold text-amber-900">{tr('Yours', 'உங்களுடையது')}</span>}
                </p>
                <p className="text-xs text-slate-700 flex items-center gap-1 min-w-0">
                  <ArrowRight className="w-3 h-3 shrink-0" aria-hidden /><span className="truncate">{platformLabel(p.towards)}</span>
                </p>
              </li>
            );
          })}
        </ul>
      );
    }
    return <p className="text-xs text-slate-600">{tr('CMRL lists lifts and escalators that stop at this level.', 'இந்த தளத்தில் நிற்கும் மின்தூக்கிகள், நகரும் படிக்கட்டுகள் உள்ளன.')}</p>;
  };

  const connector = (i: number) => {
    const g = model.gaps[i];
    const items: [number | boolean, React.ReactNode, string][] = [
      [g.lifts, <ArrowUpDown className="w-3.5 h-3.5" aria-hidden />, tr(`${g.lifts} lift${g.lifts === 1 ? '' : 's'}`, `${g.lifts} மின்தூக்கி`)],
      [g.escalators, <MoveVertical className="w-3.5 h-3.5" aria-hidden />, tr(`${g.escalators} escalator${g.escalators === 1 ? '' : 's'}`, `${g.escalators} நகரும் படிக்கட்டு`)],
      [i === 0 && stairs, <span className="text-xs font-black" aria-hidden>≡</span>, tr('stairs', 'படிக்கட்டு')],
    ];
    const shown = items.filter(([n]) => n);
    return (
      <div className="relative flex items-stretch min-h-10 pl-[18px]" aria-hidden={shown.length === 0}>
        <span className={`w-1 rounded-full text-slate-400 ${flow === 'none' ? 'bg-slate-200' : 'flow-line'}`} data-dir={flow === 'out' ? 'up' : 'down'} />
        <ul className="flex flex-wrap items-center gap-1 pl-4 py-1.5 text-xs text-slate-700">
          {shown.length ? shown.map(([, icon, label]) => (
            <li key={label} className="px-2 py-0.5 rounded-full bg-slate-100 font-semibold flex items-center gap-1">{icon}{label}</li>
          )) : <li className="text-slate-500">{tr('Connection not listed by CMRL', 'CMRL பட்டியலில் இல்லை')}</li>}
        </ul>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-gradient-to-b from-white to-slate-50 p-3 sm:p-4 mb-5" aria-labelledby="station-map-h">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h3 id="station-map-h" className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <MapPinned className="w-4 h-4 text-[#0066B2]" aria-hidden />{tr('Station map', 'நிலைய வரைபடம்')}
          </h3>
          <p className="text-xs text-slate-600">
            {flow === 'out' ? tr('From the platform up to the street. Tap a gate.', 'நடைமேடையிலிருந்து தெரு வரை. வாயிலைத் தட்டவும்.')
              : flow === 'in' ? tr('From the street to your platform.', 'தெருவிலிருந்து உங்கள் நடைமேடை வரை.')
              : tr('Levels in the order you pass through them.', 'நீங்கள் கடக்கும் வரிசையில் தளங்கள்.')}
          </p>
        </div>
        <a href={mapsUrl} target="_blank" rel="noreferrer"
          className="shrink-0 min-h-11 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 flex items-center gap-1">
          {tr('Street map', 'தெரு வரைபடம்')}<ArrowRight className="w-3.5 h-3.5" aria-hidden />
        </a>
      </div>

      <ol className="stagger">
        {model.levels.map((key, i) => {
          const [title, badge, icon] = levelTitle[key];
          return (
            <li key={key}>
              {i > 0 && connector(i - 1)}
              <div className={`rounded-2xl border bg-white p-2.5 shadow-[0_1px_2px_rgb(15_23_42/0.05)] ${key === 'platform' && highlightPlatforms.length ? 'border-amber-300' : 'border-slate-200'}`}>
                <p className="flex items-center gap-2 mb-2 text-xs font-extrabold text-slate-900">
                  <span className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs" aria-hidden>{badge}</span>
                  <span className="text-[#0066B2]">{icon}</span>{title}
                </p>
                {body(key)}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs leading-snug text-slate-600">
        {tr('Schematic, not to scale: levels and counts from CMRL’s station page. CMRL does not publish floor plans, so gate positions are not shown.',
          'அளவுக்கு ஏற்றதல்ல: தளங்களும் எண்ணிக்கையும் CMRL நிலையப் பக்கத்திலிருந்து. CMRL தரைத் திட்டங்களை வெளியிடவில்லை.')}
      </p>
    </section>
  );
};

export default StationMap;
