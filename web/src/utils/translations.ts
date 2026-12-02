import { Language, CrowdLevel, JourneyOptionType, TelemetryDataSource } from '../types';

export interface TranslationDictionary {
  tagline: string;
  heroQuestion: string;
  heroSubtitle: string;
  fromLabel: string;
  toLabel: string;
  departLabel: string;
  swapTooltip: string;
  
  // Journey Options
  fareLabel: string;
  
  // Train Card
  arrivingIn: string;
  hideRecBtn: string;
  coachAdvice: string;
  mlConfidence: string;
  
  // Data Transparency
  predictedSource: string;
  snapshotSource: string;
  closedSource: string;
  
  // Failure / Status States
  closedTitle: string;
  closedDesc: string;
  
  // Navigation Tabs

  // Accessibility & Crowd Labels
  crowdLowDesc: string;
  crowdModDesc: string;
  crowdHighDesc: string;
  crowdPackedDesc: string;
}

export const translations: Record<Language, TranslationDictionary> = {
  en: {
    tagline: 'Predictive Commuter Engine',
    heroQuestion: 'Which journey should I take?',
    heroSubtitle: 'Compares upcoming trains by arrival time, predicted crowding and changes, using the official CMRL timetable and fare chart.',
    fromLabel: 'From Station',
    toLabel: 'To Destination',
    departLabel: 'Departure',
    swapTooltip: 'Swap stations',

    fareLabel: 'Fare',

    arrivingIn: 'Leaves in',
    hideRecBtn: 'Hide details',
    coachAdvice: 'Coach Staging Recommendation',
    mlConfidence: 'Model confidence',

    predictedSource: 'ML model · live API',
    snapshotSource: 'ML model · offline copy',
    closedSource: 'Service Closed',

    closedTitle: 'CMRL Metro Services Closed',
    closedDesc: 'Chennai Metro trains run from 05:00 AM to 11:00 PM. Pick a time within service hours to plan ahead.',


    crowdLowDesc: 'Low crowd · seats likely',
    crowdModDesc: 'Moderate · standing room, few seats',
    crowdHighDesc: 'High crowd · standing only',
    crowdPackedDesc: 'Packed · you may need the next train',
  },
  ta: {
    tagline: 'முன்கணிப்பு பயண வழிகாட்டி',
    heroQuestion: 'நான் எந்தப் பயணத்தைத் தேர்ந்தெடுக்க வேண்டும்?',
    heroSubtitle: 'அதிகாரப்பூர்வ CMRL நேர அட்டவணை மற்றும் கட்டண அட்டவணையைக் கொண்டு, வருகை நேரம், கணிக்கப்பட்ட நெரிசல், மாற்றங்களை ஒப்பிடுகிறது.',
    fromLabel: 'புறப்படும் நிலையம்',
    toLabel: 'சேரும் இடம்',
    departLabel: 'புறப்படும் நேரம்',
    swapTooltip: 'நிலையங்களை மாற்றுக',

    fareLabel: 'வழக்கமான கட்டணம்',

    arrivingIn: 'புறப்படும் நேரம் இன்னும்',
    hideRecBtn: 'விவரங்களை மறை',
    coachAdvice: 'பெட்டி பரிந்துரை',
    mlConfidence: 'AI கணிப்பு உறுதி',

    predictedSource: 'AI மாதிரி · நேரலை API',
    snapshotSource: 'AI மாதிரி · சேமித்த நகல்',
    closedSource: 'சேவை நிறுத்தம்',

    closedTitle: 'சென்னை மெட்ரோ சேவை தற்போது இயங்கவில்லை',
    closedDesc: 'மெட்ரோ ரயில்கள் காலை 5:00 முதல் இரவு 11:00 மணி வரை மட்டுமே இயங்கும்.',


    crowdLowDesc: 'குறைந்த நெரிசல் • பல காலி இருக்கைகள் உண்டு',
    crowdModDesc: 'நடுத்தர நெரிசல் • நிற்க இடம் உண்டு, சில இருக்கைகள்',
    crowdHighDesc: 'அதிக நெரிசல் • நிற்க மட்டுமே முடியும், அவசர நேரம்',
    crowdPackedDesc: 'கடும் நெரிசல் • அடுத்த ரயிலுக்காக காத்திருக்கலாம்',
  },
};

export function getCrowdAccessibleLabel(level: CrowdLevel, lang: Language = 'en'): string {
  const t = translations[lang];
  switch (level) {
    case 'Low':
      return t.crowdLowDesc;
    case 'Moderate':
      return t.crowdModDesc;
    case 'High':
      return t.crowdHighDesc;
    case 'Very High':
    case 'Overflowing':
      return t.crowdPackedDesc;
    default:
      return level;
  }
}
