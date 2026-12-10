import { LIVE } from '../services/config';

/** Today's date key (YYYY-MM-DD, device time). */
export function localTodayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * "Today". Live: the clinic's date, as the server reports it with each schedule load
 * (`setTodayKey`), else the phone's date; refreshed when the app returns to the foreground
 * (`refreshTodayKey`), so a phone left open overnight moves on to the new day.
 * Demo: the prototype's fixed day, which the seed data hangs off.
 *
 * A live binding: importers always read the current value.
 */
export let TODAY_KEY = LIVE ? localTodayKey() : '2026-10-05';
/** The clinic's date and the phone's date when it was given: the clinic's day stays put until the phone's day moves on. */
let clinicDay: { key: string; phoneKey: string } | null = null;

/** Live: the server's (clinic time zone) date for today. Ignored in the demo or when malformed. */
export function setTodayKey(key: string | null | undefined) {
  if (!LIVE || !key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
  clinicDay = { key, phoneKey: localTodayKey() };
  TODAY_KEY = key;
}

/** Live: called on foreground. Keeps the clinic's date while the phone's day is unchanged, else moves to the phone's new day until the next server load. */
export function refreshTodayKey(now = new Date()) {
  if (!LIVE) return;
  const phone = localTodayKey(now);
  if (clinicDay && clinicDay.phoneKey === phone) TODAY_KEY = clinicDay.key;
  else {
    clinicDay = null;
    TODAY_KEY = phone;
  }
}

/**
 * The clinic's clock. Appointment times from the server are clinic (IST, UTC+5:30, no daylight
 * saving) wall-clock times, so "how late" and "opens at" are worked out on that clock, not the
 * phone's, which may be set to another zone. Demo: the phone's clock, as before.
 */
const CLINIC_OFFSET_MS = 330 * 60_000;
const clinicWall = (d: Date) => new Date(d.getTime() + CLINIC_OFFSET_MS);

/** Seconds since the clinic's midnight. */
export function clinicSecondsOfDay(now = new Date()): number {
  if (!LIVE) return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const c = clinicWall(now);
  return c.getUTCHours() * 3600 + c.getUTCMinutes() * 60 + c.getUTCSeconds();
}

/** Minutes since the clinic's midnight. */
export const clinicMinutesOfDay = (now = new Date()): number => Math.floor(clinicSecondsOfDay(now) / 60);

/** A moment as the clinic's "9:05 AM". */
export function clinicClock12(d: Date): string {
  const c = LIVE ? clinicWall(d) : d;
  const hours = LIVE ? c.getUTCHours() : c.getHours();
  const minutes = LIVE ? c.getUTCMinutes() : c.getMinutes();
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** The moment a clinic date (YYYY-MM-DD) and clinic time (minutes since midnight) stand for. */
export function clinicMoment(dateKey: string, minutes: number): Date {
  const [y, mo, d] = dateKey.split('-').map(Number);
  if (!LIVE) return new Date(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60);
  return new Date(Date.UTC(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60) - CLINIC_OFFSET_MS);
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(key: string, days: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

export function daysBetween(fromKey: string, toKeyValue: string): number {
  return Math.round((parseKey(toKeyValue).getTime() - parseKey(fromKey).getTime()) / 86400000);
}

/** "Mon, 12 Oct 2026" */
export function longDate(key: string): string {
  const d = parseKey(key);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "12 Oct" */
export function shortDate(key: string): string {
  const d = parseKey(key);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "05 Oct 2026" */
export function recordDate(key: string): string {
  const d = parseKey(key);
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "October 2026" */
export function monthYear(d: Date): string {
  return `${FULL_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "Mon, 2 Nov 2026" → "2 November" */
export function dayMonthLong(label: string): string {
  const m = label.match(/(\d{1,2}) (\w{3})/);
  if (!m) return label;
  const month = FULL_MONTHS[MONTHS.indexOf(m[2])] ?? m[2];
  return `${m[1]} ${month}`;
}

/** Date picker rows, keyed so a sheet can show labels and hand back the day. */
export function dateOptions(count = 90, startKey = TODAY_KEY): { key: string; label: string }[] {
  return Array.from({ length: count }, (_, i) => {
    const key = addDays(startKey, i);
    return { key, label: longDate(key) };
  });
}

export const keyOfLabel = (label: string, options: { key: string; label: string }[]) =>
  options.find((o) => o.label === label)?.key;

/** "09:00 AM" → minutes since midnight. */
export function minutesOf(time: string): number {
  const m = time.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return 0;
  const h = (Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  return h * 60 + Number(m[2]);
}

export function timeLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** Half-hour steps across the working day. */
export const TIME_OPTIONS = Array.from({ length: 33 }, (_, i) => timeLabel(6 * 60 + i * 30));

export function clock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** "5:44 PM" for a server timestamp, in the phone's time zone. */
export function clockOf(iso: string): string {
  const d = new Date(iso);
  const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
}

export function nowTime(): string {
  const d = new Date();
  const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
}

const FULL_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Monday, 5 October 2026" (`withYear` false: "Monday, 5 October") */
export function fullDate(key: string, withYear = true): string {
  const d = parseKey(key);
  return `${FULL_WEEKDAYS[d.getDay()]}, ${d.getDate()} ${FULL_MONTHS[d.getMonth()]}${withYear ? ` ${d.getFullYear()}` : ''}`;
}

/** The "Today · Mon, 5 Oct" label: the real date live, the blueprint's in the demo. */
export function todayHeader(): string {
  if (!LIVE) return 'Today · Mon, 5 Oct';
  const d = parseKey(TODAY_KEY);
  return `Today · ${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Live: by the time of day; the demo always says good morning. */
export function greeting(now = new Date()): string {
  if (!LIVE) return 'Good morning';
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
