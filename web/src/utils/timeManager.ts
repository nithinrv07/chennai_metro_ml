import { isPeakTime, isServiceOpen, dayIndexOf } from './network';

export type TimeMode = 'live' | 'rush_morning' | 'midday' | 'rush_evening' | 'late_evening' | 'custom';

export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

export const TIME_PRESETS: {
  id: TimeMode;
  label: string;
  sublabel: string;
  timeStr: string;
  hours: number;
  minutes: number;
  iconType: 'morning' | 'optimal' | 'afternoon' | 'evening' | 'night';
}[] = [
  { id: 'rush_morning', label: 'Morning rush', sublabel: 'Official peak 08:00 - 11:00', timeStr: '08:45 AM', hours: 8, minutes: 45, iconType: 'morning' },
  { id: 'midday', label: 'Midday', sublabel: 'Off-peak, trains every 7 min', timeStr: '02:30 PM', hours: 14, minutes: 30, iconType: 'afternoon' },
  { id: 'rush_evening', label: 'Evening rush', sublabel: 'Official peak 17:00 - 20:00', timeStr: '06:30 PM', hours: 18, minutes: 30, iconType: 'evening' },
  { id: 'late_evening', label: 'Late evening', sublabel: 'After 22:00 trains every 15 min', timeStr: '10:15 PM', hours: 22, minutes: 15, iconType: 'night' },
];

export function formatTime12h(hours: number, minutes: number, seconds?: number): string {
  const period = hours >= 12 ? 'PM' : 'AM';
  const h = hours % 12 === 0 ? 12 : hours % 12;
  const pad = (n: number) => String(n).padStart(2, '0');
  return seconds !== undefined
    ? `${pad(h)}:${pad(minutes)}:${pad(seconds)} ${period}`
    : `${pad(h)}:${pad(minutes)} ${period}`;
}

export function computeRealArrivalTime(hours: number, minutes: number, arrivalMinutes: number): string {
  const total = (hours * 60 + minutes + arrivalMinutes) % (24 * 60);
  return formatTime12h(Math.floor(total / 60), total % 60);
}

/** JavaScript Date.getDay() index (0 = Sunday) to a day name. */
export function getDayName(jsDayIndex: number): DayOfWeek {
  const days: DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[((jsDayIndex % 7) + 7) % 7];
}

/** Current wall-clock time in Chennai, whatever time zone the browser is in. */
export function chennaiNow(date: Date = new Date()): { day: DayOfWeek; hours: number; minutes: number; seconds: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', weekday: 'long', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '0';
  return {
    day: get('weekday') as DayOfWeek,
    hours: Number(get('hour')) % 24,
    minutes: Number(get('minute')),
    seconds: Number(get('second')),
  };
}

/** Peak status from the official CMRL timetable (weekday/Saturday 08-11 & 17-20, Sunday 12-20). */
export function evaluatePeakStatus(hours: number, minutes: number, dayName: DayOfWeek): {
  isPeak: boolean;
  peakLabel: string;
  peakBadgeType: 'peak' | 'optimal' | 'moderate' | 'night';
} {
  const m = hours * 60 + minutes;
  if (!isServiceOpen(m)) return { isPeak: false, peakLabel: 'Metro closed (runs 05:00 - 23:00)', peakBadgeType: 'night' };
  if (isPeakTime(dayIndexOf(dayName), m)) {
    return { isPeak: true, peakLabel: dayName === 'Sunday' ? 'Sunday peak (12:00 - 20:00)' : 'Peak hours', peakBadgeType: 'peak' };
  }
  if (m >= 22 * 60) return { isPeak: false, peakLabel: 'Late evening, trains less frequent', peakBadgeType: 'night' };
  return { isPeak: false, peakLabel: 'Off-peak', peakBadgeType: 'optimal' };
}
