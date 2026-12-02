import { Language, CrowdLevel } from '../types';

/**
 * Crowd labels in words, so crowding is never conveyed by colour alone.
 * Other UI strings live next to the components that use them.
 */
const CROWD_LABELS: Record<Language, Record<'Low' | 'Moderate' | 'High' | 'Packed', string>> = {
  en: {
    Low: 'Low crowd · seats likely',
    Moderate: 'Moderate · standing room, few seats',
    High: 'High crowd · standing only',
    Packed: 'Packed · you may need the next train',
  },
  ta: {
    Low: 'குறைந்த நெரிசல் • பல காலி இருக்கைகள் உண்டு',
    Moderate: 'நடுத்தர நெரிசல் • நிற்க இடம் உண்டு, சில இருக்கைகள்',
    High: 'அதிக நெரிசல் • நிற்க மட்டுமே முடியும்',
    Packed: 'கடும் நெரிசல் • அடுத்த ரயிலுக்காக காத்திருக்கலாம்',
  },
};

export function getCrowdAccessibleLabel(level: CrowdLevel, lang: Language = 'en'): string {
  const t = CROWD_LABELS[lang];
  switch (level) {
    case 'Low': return t.Low;
    case 'Moderate': return t.Moderate;
    case 'High': return t.High;
    case 'Very High':
    case 'Overflowing': return t.Packed;
    default: return level;
  }
}
