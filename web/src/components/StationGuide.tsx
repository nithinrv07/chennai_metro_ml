import React, { useEffect, useMemo, useState } from 'react';
import { X, Search, Accessibility, ArrowUpDown, Footprints, ParkingSquare, MoveVertical, DoorOpen, Ticket, TrainFront, ExternalLink } from 'lucide-react';
import { Language } from '../types';
import { stationName, stationShort, STATION_BY_ID } from '../utils/network';
import { stationPlatforms, platformLabel, LAYOUT_RETRIEVED } from '../utils/stationPlatforms';
import { getStationDetails, gatesFor, hasDetails, isStepFree, Gate, LiftOrEscalator } from '../utils/stationDetails';

export type GuideMode = 'board' | 'exit' | 'browse';

interface StationGuideProps {
  stationId: string;
  mode?: GuideMode;
  /** Platforms to highlight ("your train"). */
  highlightPlatforms?: number[];
  language?: Language;
  onClose: () => void;
}

const lineClasses = (line: 'blue' | 'green') => (line === 'green'
  ? { bar: 'bg-emerald-600', soft: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-800' }
  : { bar: 'bg-[#0066B2]', soft: 'bg-blue-50 border-blue-200', text: 'text-[#0066B2]' });

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function liftGroup(l: LiftOrEscalator): 'street' | 'platform' | 'other' {
  const t = l.levels.toLowerCase();
  if (/platform|pl-/.test(t)) return 'platform';
  if (/street|subway|fob|bridge/.test(t)) return 'street';
  return 'other';
}

const AccessIcons: React.FC<{ gate: Gate; tr: (en: string, ta: string) => string }> = ({ gate, tr }) => {
  const items: [boolean | undefined, React.ReactNode, string][] = [
    [gate.access.lift, <ArrowUpDown className="w-3.5 h-3.5" />, tr('Lift', 'மின்தூக்கி')],
    [gate.access.escalator, <MoveVertical className="w-3.5 h-3.5" />, tr('Escalator', 'நகரும் படிக்கட்டு')],
    [gate.access.stairs, <Footprints className="w-3.5 h-3.5" />, tr('Stairs', 'படிக்கட்டு')],
    [gate.access.parking, <ParkingSquare className="w-3.5 h-3.5" />, tr('Parking', 'வாகன நிறுத்தம்')],
  ];
  const shown = items.filter(([on]) => on);
  if (!shown.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={tr('Access at this gate', 'இந்த வாயிலில் வசதிகள்')}>
      {isStepFree(gate) && (
        <li className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-900 text-xs font-bold flex items-center gap-1">
          <Accessibility className="w-3.5 h-3.5" aria-hidden />{tr('Step-free', 'படியில்லா வழி')}
        </li>
      )}
      {shown.map(([, icon, label]) => (
        <li key={label} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1">
          <span aria-hidden>{icon}</span>{label}
        </li>
      ))}
    </ul>
  );
};

/** One station, floor by floor: street gates, concourse, platforms. Data from CMRL station pages. */
export const StationGuide: React.FC<StationGuideProps> = ({ stationId, mode = 'browse', highlightPlatforms = [], language = 'en', onClose }) => {
  const isTa = language === 'ta';
  const tr = (en: string, ta: string) => (isTa ? ta : en);
  const station = STATION_BY_ID.get(stationId);
  const details = getStationDetails(stationId);
  const platforms = stationPlatforms(stationId);
  const [query, setQuery] = useState('');
  const matches = useMemo(() => gatesFor(stationId, query), [stationId, query]);
  const gates = details?.gates ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const active = gates.find(g => g.gate === selected) ?? (query ? matches[0] : undefined) ?? gates.find(hasDetails) ?? gates[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => { setSelected(null); }, [query]);

  const lifts = details?.liftsAndEscalators ?? [];
  const count = (group: ReturnType<typeof liftGroup>, kind: 'Lift' | 'Escalator') =>
    lifts.filter(l => liftGroup(l) === group && l.name.toLowerCase().startsWith(kind.toLowerCase())).length;
  const suggestions = useMemo(() => [...new Set(gates.flatMap(g => g.landmarks))].slice(0, 8), [gates]);
  const lines = station?.lines ?? [];

  const subtitle = mode === 'exit' ? tr('Find the right exit', 'சரியான வெளியேறும் வழியைக் கண்டறியவும்')
    : mode === 'board' ? tr('Where to go for your train', 'உங்கள் ரயிலுக்கு எங்கே செல்வது')
    : tr('Station guide', 'நிலைய வழிகாட்டி');

  const level = (badge: string, title: string, icon: React.ReactNode, children: React.ReactNode, last = false) => (
    <section className="relative pl-12" aria-label={title}>
      <div className="absolute left-0 top-0 w-9 h-9 rounded-xl bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center" aria-hidden>{badge}</div>
      {!last && <div className="absolute left-[17px] top-10 bottom-0 w-0.5 bg-slate-200" aria-hidden />}
      <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 min-h-9">{icon}{title}</h3>
      <div className="pb-6 pt-1 space-y-3">{children}</div>
    </section>
  );

  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="guide-title" onClick={onClose}>
      <div className="animate-fade-up bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <header className="sticky top-0 z-10 bg-white/95 backdrop-blur px-5 pt-4 pb-3 border-b border-slate-100 flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
              {lines.map(l => <span key={l} className={`w-2.5 h-2.5 rounded-full ${lineClasses(l as 'blue' | 'green').bar}`} aria-hidden />)}
              {subtitle}
            </p>
            <h2 id="guide-title" className="text-lg font-extrabold text-slate-900 leading-tight">{stationShort(stationId)}</h2>
            {station && 'tamil' in station && <p className="text-xs text-slate-600" lang="ta">{(station as { tamil?: string }).tamil}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={tr('Close', 'மூடு')} className="w-11 h-11 shrink-0 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="p-5">
          {/* Street level */}
          {level('G', tr('Street level: entry & exit gates', 'தெரு நிலை: நுழைவு & வெளியேறும் வாயில்கள்'), <DoorOpen className="w-4 h-4 text-[#0066B2]" aria-hidden />, <>
            {gates.length > 1 && (
              <div className="space-y-2">
                <label className="relative block">
                  <span className="sr-only">{tr('Where are you going?', 'எங்கே செல்கிறீர்கள்?')}</span>
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
                  <input value={query} onChange={e => setQuery(e.target.value)}
                    placeholder={mode === 'exit' ? tr('Where are you going? e.g. bus stop, hospital', 'எங்கே செல்கிறீர்கள்? எ.கா. பேருந்து நிறுத்தம்') : tr('Search a place near the station', 'நிலையத்திற்கு அருகிலுள்ள இடம்')}
                    className="w-full min-h-11 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-300 text-sm focus:outline-none focus:border-blue-600" />
                </label>
                {!query && suggestions.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" aria-label={tr('Nearby places', 'அருகிலுள்ள இடங்கள்')}>
                    {suggestions.map(s => (
                      <button key={s} type="button" onClick={() => setQuery(s)}
                        className="shrink-0 min-h-9 px-3 rounded-full border border-slate-200 bg-white hover:bg-blue-50 text-xs font-semibold text-slate-700 cursor-pointer">
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                {query && (
                  <p className="text-sm font-semibold text-slate-800" role="status">
                    {matches.length
                      ? tr(`Use gate ${matches.map(g => g.gate).join(', ')}`, `வாயில் ${matches.map(g => g.gate).join(', ')} வழியாகச் செல்லவும்`)
                      : tr('No gate lists that place. Try another word.', 'அந்த இடம் எந்த வாயிலிலும் இல்லை. வேறு சொல்லை முயற்சிக்கவும்.')}
                  </p>
                )}
              </div>
            )}

            {gates.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Gates', 'வாயில்கள்')}>
                  {gates.map(g => {
                    const isActive = active?.gate === g.gate;
                    const isMatch = query && matches.includes(g);
                    return (
                      <button key={g.gate} type="button" onClick={() => setSelected(g.gate)} aria-pressed={isActive}
                        aria-label={tr(`Gate ${g.gate}${isStepFree(g) ? ', step-free' : ''}`, `வாயில் ${g.gate}`)}
                        className={`min-w-12 min-h-12 px-3 rounded-2xl border-2 font-extrabold text-base flex items-center justify-center gap-1 cursor-pointer transition-colors
                          ${isActive ? 'bg-slate-900 border-slate-900 text-white' : isMatch ? 'bg-amber-50 border-amber-400 text-slate-900' : 'bg-white border-slate-200 text-slate-900 hover:border-slate-400'}
                          ${query && !isMatch && !isActive ? 'opacity-50' : ''}`}>
                        {g.gate}
                        {isStepFree(g) && <Accessibility className="w-3.5 h-3.5" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
                {active && (
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                    <p className="text-sm font-extrabold text-slate-900">{tr(`Gate ${active.gate} leads to`, `வாயில் ${active.gate} செல்லும் இடங்கள்`)}</p>
                    {active.landmarks.length ? (
                      <ul className="text-sm text-slate-800 grid sm:grid-cols-2 gap-x-4 gap-y-1">
                        {active.landmarks.map(l => <li key={l} className="flex gap-1.5"><span className="text-slate-400" aria-hidden>•</span>{l}</li>)}
                      </ul>
                    ) : (
                      <p className="text-sm text-slate-600">{tr('CMRL has not published details for this gate.', 'இந்த வாயிலுக்கான விவரங்களை CMRL வெளியிடவில்லை.')}</p>
                    )}
                    <AccessIcons gate={active} tr={tr} />
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-600">{tr('No gate information published for this station.', 'இந்த நிலையத்திற்கு வாயில் தகவல் இல்லை.')}</p>
            )}
            {(count('street', 'Lift') > 0 || count('street', 'Escalator') > 0) && (
              <p className="text-xs text-slate-600">{tr(
                `${plural(count('street', 'Lift'), 'lift', 'lifts')} and ${plural(count('street', 'Escalator'), 'escalator', 'escalators')} between the street and the concourse.`,
                `தெருவுக்கும் தளத்திற்கும் இடையே ${count('street', 'Lift')} மின்தூக்கிகள், ${count('street', 'Escalator')} நகரும் படிக்கட்டுகள்.`)}</p>
            )}
          </>)}

          {/* Concourse */}
          {level('C', tr('Concourse: tickets & fare gates', 'தளம்: டிக்கெட் & கட்டண வாயில்கள்'), <Ticket className="w-4 h-4 text-[#0066B2]" aria-hidden />, <>
            <p className="text-sm text-slate-700">{tr(
              'Buy a token or QR ticket, or tap your Singara Chennai card, then pass the fare gates into the paid area.',
              'டோக்கன் அல்லது QR டிக்கெட் வாங்கவும், அல்லது சிங்கார சென்னை கார்டைத் தட்டவும்; பின் கட்டண வாயில் வழியாக உள்ளே செல்லவும்.')}</p>
            {(count('platform', 'Lift') > 0 || count('platform', 'Escalator') > 0) && (
              <p className="text-xs text-slate-600">{tr(
                `${plural(count('platform', 'Lift'), 'lift', 'lifts')} and ${plural(count('platform', 'Escalator'), 'escalator', 'escalators')} connect the concourse and the platforms.`,
                `நடைமேடைக்கு ${count('platform', 'Lift')} மின்தூக்கிகள், ${count('platform', 'Escalator')} நகரும் படிக்கட்டுகள்.`)}</p>
            )}
          </>)}

          {/* Platforms */}
          {level('P', tr('Platforms', 'நடைமேடைகள்'), <TrainFront className="w-4 h-4 text-[#0066B2]" aria-hidden />, <>
            {platforms.length ? (
              <ul className="grid grid-cols-2 gap-2">
                {platforms.map(p => {
                  const c = lineClasses(p.line);
                  const yours = highlightPlatforms.includes(p.number);
                  return (
                    <li key={`${p.line}-${p.number}`}
                      className={`relative rounded-2xl border-2 p-3 overflow-hidden ${yours ? 'border-amber-400 bg-amber-50 shadow-sm' : `${c.soft}`}`}>
                      <span className={`absolute left-0 top-0 bottom-0 w-1.5 ${c.bar}`} aria-hidden />
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-extrabold text-slate-900 font-mono leading-none">{p.number}</span>
                        <span className={`text-xs font-bold ${c.text}`}>{p.line === 'green' ? tr('Green Line', 'பச்சை வழி') : tr('Blue Line', 'நீல வழி')}</span>
                      </div>
                      <p className="text-sm font-semibold text-slate-800 mt-1">{tr('Towards', 'நோக்கி')} {platformLabel(p.towards)}</p>
                      {yours && <p className="mt-1 text-xs font-extrabold text-amber-900">{tr('Your train', 'உங்கள் ரயில்')}</p>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-slate-600">{tr('No platform information published.', 'நடைமேடை தகவல் இல்லை.')}</p>
            )}
          </>, true)}

          {lifts.length > 0 && (
            <details className="group rounded-2xl border border-slate-200 mb-4">
              <summary className="min-h-12 px-4 flex items-center justify-between cursor-pointer text-sm font-bold text-slate-900 list-none">
                {tr(`All lifts and escalators (${lifts.length})`, `அனைத்து மின்தூக்கிகள், நகரும் படிக்கட்டுகள் (${lifts.length})`)}
                <span className="text-slate-500 group-open:rotate-180 transition-transform" aria-hidden>▾</span>
              </summary>
              <ul className="px-4 pb-3 divide-y divide-slate-100 text-sm">
                {lifts.map((l, i) => (
                  <li key={i} className="py-2 flex justify-between gap-3">
                    <span className="font-semibold text-slate-900">{l.name}</span>
                    <span className="text-right text-slate-700">{l.levels}{l.location ? <span className="block text-xs text-slate-600">{l.location}</span> : null}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <p className="text-xs text-slate-600">
            {tr('Gates, platforms, lifts and escalators from CMRL’s station page', 'வாயில்கள், நடைமேடைகள், மின்தூக்கிகள்: CMRL நிலையப் பக்கம்')}
            {details?.sources[0] && <> (<a href={details.sources[0]} target="_blank" rel="noreferrer" className="underline font-semibold text-slate-800 inline-flex items-center gap-0.5">{stationName(stationId)}<ExternalLink className="w-3 h-3" aria-hidden /></a>)</>}
            {tr(`, retrieved ${LAYOUT_RETRIEVED}. Gates can close for works; follow station signs.`, `, ${LAYOUT_RETRIEVED} அன்று பெறப்பட்டது. பணிகளுக்காக வாயில்கள் மூடப்படலாம்; நிலைய அறிவிப்புகளைப் பின்பற்றவும்.`)}
          </p>
        </div>
      </div>
    </div>
  );
};

export default StationGuide;
