import { createContext, useContext } from 'react';
import type { ModelSource } from './utils/crowdModel';
import type { DayOfWeek } from './utils/timeManager';

/** The time the app is planning for (live Chennai time or a time picked by the commuter). */
export interface AppClock {
  dayIndex: number; // 0 = Monday
  dayName: DayOfWeek;
  minute: number; // minute of day
  isLive: boolean;
  isPeak: boolean;
  timeLabel: string;
  modelSource: ModelSource;
  modelVersion: number;
}

export const ClockContext = createContext<AppClock>({
  dayIndex: 0, dayName: 'Monday', minute: 9 * 60, isLive: true, isPeak: true, timeLabel: '09:00 AM',
  modelSource: 'bundled', modelVersion: 0,
});

export const useClock = () => useContext(ClockContext);
