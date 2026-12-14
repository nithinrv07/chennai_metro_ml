/**
 * One place for how each metro line looks and is named, so a new line only needs an entry here.
 * Yellow text and fills use dark ink: white on yellow fails contrast.
 */
import type { LineId } from './network';

export interface LineStyle {
  /** Stroke / fill colour for maps and charts. */
  hex: string;
  /** Solid swatch (dots, side bars). */
  bar: string;
  /** Light tinted surface with a matching border. */
  soft: string;
  /** Text in the line's colour that passes contrast on white. */
  text: string;
  /** Hero card gradient that carries white text. */
  hero: string;
  /** Small "Yellow Line" pill on the hero card. */
  pill: string;
  en: string;
  ta: string;
  shortEn: string;
  shortTa: string;
}

export const LINE_STYLE: Record<LineId, LineStyle> = {
  blue: {
    hex: '#0066B2', bar: 'bg-[#0066B2]', soft: 'bg-blue-50 border-blue-200', text: 'text-[#0066B2]',
    hero: 'from-[#0a7bd1] to-[#004f8b]', pill: 'bg-white/15 ring-1 ring-white/30 text-white',
    en: 'Blue Line', ta: 'நீல வழி', shortEn: 'Blue', shortTa: 'நீலம்',
  },
  green: {
    hex: '#059669', bar: 'bg-emerald-600', soft: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-800',
    hero: 'from-emerald-600 to-emerald-800', pill: 'bg-white/15 ring-1 ring-white/30 text-white',
    en: 'Green Line', ta: 'பச்சை வழி', shortEn: 'Green', shortTa: 'பச்சை',
  },
  yellow: {
    hex: '#E5A800', bar: 'bg-[#F2B705]', soft: 'bg-amber-50 border-amber-300', text: 'text-amber-800',
    hero: 'from-amber-700 to-amber-900', pill: 'bg-[#FFD23F] text-slate-900',
    en: 'Yellow Line', ta: 'மஞ்சள் வழி', shortEn: 'Yellow', shortTa: 'மஞ்சள்',
  },
};

export const lineStyle = (line: string | undefined): LineStyle => LINE_STYLE[(line ?? 'blue') as LineId] ?? LINE_STYLE.blue;

export const lineName = (line: string | undefined, isTa: boolean): string => (isTa ? lineStyle(line).ta : lineStyle(line).en);
