export type CommuterPersona = 'student' | 'commuter' | 'shift' | 'explorer';

export type PriorityPreference = 'highest_probability' | 'fastest_travel' | 'guaranteed_seat' | 'min_walking';

export type CrowdLevel = 'Low' | 'Moderate' | 'High' | 'Very High' | 'Overflowing';

export type MetroLineType = 'Blue Line' | 'Green Line' | 'Yellow Line';

export interface BusTransit {
  id: string;
  routeNumber: string; // timetable run number, e.g. 'BL-147'
  name: string; // e.g. 'Blue Line • Airport Express'
  lineType?: MetroLineType;
  lineColor?: 'blue' | 'green' | 'yellow';
  destination: string;
  currentLocation: string;
  nextStop: string;
  arrivalMinutes: number;
  realArrivalTime?: string; // e.g. '08:28 AM'
  boardingProbability: number; // 0 - 100
  crowdLevel: CrowdLevel;
  capacityPercentage: number; // 0 - 100
  seatsAvailable: number;
  totalCapacity: number;
  historicalSuccessRate: number; // e.g. 91%
  confidenceScore: number; // e.g. 96.4%
  isRecommended?: boolean;
  coachReason?: string;
  coachCoachType?: 'standard' | 'double_decker' | 'electric_rapid' | 'articulated';
  fare: string;
  acStatus: 'Full AC' | 'Standard' | 'Eco Mode' | 'Standby';
  doorsCount: number;
  platformNumber?: string;
  wheelchairAccessible: boolean;
  crowdBreakdown: {
    front: number; // Coach 1 (DMC1 - Women/Front)
    middle: number; // Coach 2 & 3 (TC1 & TC2 - Middle)
    rear: number; // Coach 4 (DMC2 - Rear)
  };
  coachBreakdown?: {
    front: number;
    middle: number;
    rear: number;
  };
  factors: {
    label: string;
    impact: 'positive' | 'neutral' | 'negative';
    detail: string;
    points: number;
  }[];
}


export interface RouteStop {
  id: string;
  name: string;
  short: string;
  tamilName?: string;
  lines: ('blue' | 'green' | 'yellow')[];
  interchange: boolean;
  kind: 'residential' | 'cbd' | 'hub' | 'leisure';
}





export interface UserProfile {
  id: string;
  name: string;
  email: string;
  persona: CommuterPersona;
  preference: PriorityPreference;
  homeStop: string;
  primaryDestination: string;
  xpPoints: number;
  contributionsCount: number;
  /** Minutes needed to reach the platform when leaving now (ticket, stairs, walk). */
  walkMinutes?: number;
  accuracyStreak: number;
  notificationsEnabled: boolean;
  gpsEnabled: boolean;
  savedRoutes: string[];
  singaraCardBalance?: string;
}

export type Language = 'en' | 'ta';

export type JourneyOptionType = 'fastest' | 'least_crowded' | 'fewest_transfers';


export interface JourneyOption {
  type: JourneyOptionType;
  /** All the labels this journey wins (e.g. fastest AND fewest changes). */
  types: JourneyOptionType[];
  title: string;
  tamilTitle: string;
  badge: string;
  durationMinutes: number;
  durationFormatted: string;
  fare: string;
  singaraFare: string;
  stopsCount: number;
  transferCount: number;
  transferStationName?: string;
  transferInstruction?: string;
  train: BusTransit;
  crowdLevel: CrowdLevel;
  boardingProbability: number;
  coachRecommendation: string;
}
