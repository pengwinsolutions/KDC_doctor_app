/**
 * Live builds: the doctor's schedule from the backend into the stores: appointments
 * (today, upcoming, recent completed and cancelled), duty, weekly availability and
 * blocks. Ids: an appointment is its booking code; a patient is the backend memberId.
 */
import { upsertPatientStub } from './sync-records';
import { useRecords } from '../../store/records';
import type { Appointment, ApptStatus, BlockedTime, Mode, PendingAction, WorkingDay } from '../../types';
import { OFFERED_MODES } from '../../types';
import { useAppointments } from '../../store/appointments';
import { useAvailability } from '../../store/availability';
import { useConsultation } from '../../store/consultation';
import { clinicMinutesOfDay, longDate, minutesOf, setTodayKey, shortDate, timeLabel, TODAY_KEY } from '../../utils/date';
import { api } from './http';
import { setVisitReports, type VisitReport } from '../../store/visitReports';
import { registerDomain } from './sync';

/* ------------------------------------------------------------- Shapes */

export interface ApiAppointment {
  code: string;
  status: 'pending_payment' | 'requested' | 'confirmed' | 'waiting' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';
  mode: Mode;
  date: string;
  time: string;
  endTime: string;
  startsAt: string;
  isFollowUp: boolean;
  reason: string | null;
  lateMinutes: number | null;
  prescriptionCode: string | null;
  patient: { memberId: number | null; name: string; age: number | null; gender: string | null; relation: string | null };
  fee: number;
  requested: boolean;
  /** The call has ended; the visit completes once the notes or prescription are done. */
  awaitingNotes?: boolean;
}

interface ApiSchedule {
  slotMinutes: number;
  breakFrom: string | null;
  breakTo: string | null;
  onDuty: boolean;
  days: { weekday: number; on: boolean; sessions: { from: string; to: string }[]; modes: Mode[] }[];
}

export interface ApiBlock {
  id: number;
  reason: string;
  fromDate: string;
  toDate: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  note: string | null;
}

interface Paged<T> {
  rows: T[];
  total: number;
}

/* ------------------------------------------------------------ Mapping */

/** "13:30" → "01:30 PM" (the app's time label). */
export const from24 = (hhmm: string) => timeLabel(Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)));
/** "01:30 PM" → "13:30". */
export const to24 = (label: string) => {
  const m = minutesOf(label);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

const STATUS: Record<ApiAppointment['status'], ApptStatus> = {
  pending_payment: 'upcoming',
  requested: 'upcoming',
  confirmed: 'upcoming',
  waiting: 'waiting',
  in_progress: 'in-progress',
  completed: 'completed',
  cancelled: 'cancelled',
  no_show: 'no-show',
};

/** "Today, 16 Nov 2026" for today (as the blueprint shows), else "Wed, 18 Nov 2026". */
export const dayLabel = (key: string) => (key === TODAY_KEY ? longDate(key).replace(/^\w{3},/, 'Today,') : longDate(key));

export function toAppointment(a: ApiAppointment): Appointment {
  return {
    id: a.code,
    patientId: a.patient.memberId === null ? '' : String(a.patient.memberId),
    mode: a.mode,
    time: from24(a.time),
    endTime: from24(a.endTime),
    date: dayLabel(a.date),
    dateKey: a.date,
    status: STATUS[a.status],
    reason: a.reason ?? '',
    fee: a.fee,
    isFollowUp: a.isFollowUp,
    // A "requested" booking shows as upcoming: the server has no accept step, so there is nothing to accept.
    ...(a.awaitingNotes ? { awaitingNotes: true } : {}),
  };
}

const DAYS: { day: string; short: string; weekday: number }[] = [
  { day: 'Monday', short: 'Mon', weekday: 1 },
  { day: 'Tuesday', short: 'Tue', weekday: 2 },
  { day: 'Wednesday', short: 'Wed', weekday: 3 },
  { day: 'Thursday', short: 'Thu', weekday: 4 },
  { day: 'Friday', short: 'Fri', weekday: 5 },
  { day: 'Saturday', short: 'Sat', weekday: 6 },
  { day: 'Sunday', short: 'Sun', weekday: 0 },
];

/** Monday-first, as the app lists the week; times as the app's labels. */
export function toWeek(s: ApiSchedule): WorkingDay[] {
  return DAYS.map(({ day, short, weekday }) => {
    const d = s.days.find((x) => x.weekday === weekday);
    return { day, short, on: Boolean(d?.on), sessions: (d?.sessions ?? []).map((x) => ({ from: from24(x.from), to: from24(x.to) })), modes: (d?.modes ?? []).filter((m) => m !== 'audio') };
  });
}

export const weekdayOf = (short: string) => DAYS.find((d) => d.short === short)?.weekday ?? 0;

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function toBlock(b: ApiBlock): BlockedTime {
  const reason = title(b.reason);
  const date = b.fromDate === b.toDate ? longDate(b.fromDate) : `${shortDate(b.fromDate).split(' ')[0]} – ${shortDate(b.toDate)} ${b.toDate.slice(0, 4)}`;
  const from = b.startTime ? from24(b.startTime) : undefined;
  const to = b.endTime ? from24(b.endTime) : undefined;
  return {
    id: String(b.id),
    reason,
    label: b.note?.trim() || `${reason} block`,
    date,
    time: b.allDay ? 'All day' : `${from} – ${to}`,
    fromKey: b.fromDate,
    toKey: b.toDate,
    allDay: b.allDay,
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(b.note ? { note: b.note } : {}),
  };
}

/**
 * The home screen's "Pending actions", from live data: running behind on today's list,
 * and reports awaiting review (the home screen fills in the count from the records store).
 */
export function pendingFrom(appts: Appointment[], now = new Date()): PendingAction[] {
  const nowMin = clinicMinutesOfDay(now);
  const overdue = appts.filter((a) => a.dateKey === TODAY_KEY && a.status === 'upcoming' && minutesOf(a.time) + 10 < nowMin);
  const actions: PendingAction[] = [];
  if (overdue.length) {
    const behind = nowMin - Math.min(...overdue.map((a) => minutesOf(a.time)));
    actions.push({ id: 'pa0', kind: 'followup', title: `Running ${behind} minutes behind`, body: `${overdue.length} patient${overdue.length > 1 ? 's' : ''} affected · notify them of the new times`, action: 'Review', screen: 'dr-st-running-late' });
  }
  // The count comes from the report inbox (GET /doctor/reports, sync-records.ts); hidden when there are none.
  actions.push({ id: 'pa2', kind: 'report', title: 'Reports awaiting review', body: 'Lab reports shared with you by your patients', action: 'Review', screen: 'dr-reports' });
  return actions;
}

/* ------------------------------------------------------------ Loaders */

async function pages(scope: string, max: number): Promise<ApiAppointment[]> {
  const out: ApiAppointment[] = [];
  for (let page = 1; out.length < max; page++) {
    const r = await api.get<Paged<ApiAppointment>>(`doctor/appointments?scope=${scope}&page=${page}&limit=100`);
    out.push(...r.rows);
    if (out.length >= r.total || !r.rows.length) break;
  }
  return out.slice(0, max);
}

/** The clinic's date for today (the server's time zone): what "today" means on every screen. */
async function clinicToday(): Promise<void> {
  const s = await api.get<{ date?: string }>('doctor/appointments/summary').catch(() => null);
  setTodayKey(s?.date);
}

/**
 * Today, what's coming, the recent past (completed, cancelled), and consultations from earlier
 * days that were never closed (`open`: started or due before midnight, still the doctor's to finish).
 */
export async function loadAppointments(): Promise<Appointment[]> {
  const [today, upcoming, completed, cancelled, open] = await Promise.all([pages('today', 200), pages('upcoming', 300), pages('completed', 200), pages('cancelled', 100), pages('open', 100).catch(() => [] as ApiAppointment[]), clinicToday()]);
  const seen = new Set<string>();
  const rows = [...open, ...today, ...upcoming, ...completed, ...cancelled].filter((a) => !seen.has(a.code) && seen.add(a.code));
  // Every booked patient has a name on the schedule, even before their record is opened.
  for (const a of rows) if (a.patient.memberId !== null) upsertPatientStub({ id: String(a.patient.memberId), name: a.patient.name, age: a.patient.age, gender: a.patient.gender });
  const appointments = rows.map(toAppointment);
  useAppointments.setState({ appointments, heldRequests: [], pendingActions: pendingFrom(appointments) });
  return appointments;
}

/** GET doctor/appointments/:code: the booking plus the patient's medical details (logged on the server as a record read). */
interface ApiAppointmentDetail extends ApiAppointment {
  medical: { bloodGroup: string | null; allergies: string[]; conditions: string[]; medications: string[] } | null;
  /** Reports the patient shared for this visit (empty when the doctor may not read them). */
  documents?: { id: number; kind: VisitReport['kind']; title: string; sharedAt: string; viewedAt: string | null }[];
}

const fresh = new Map<string, number>();
const FRESH_MS = 60_000;

/**
 * One appointment, with what the doctor must see before treating: the patient's allergies,
 * conditions and current medicines (the schedule list carries none of these). Upserts the
 * appointment and merges the medical details into the patient. Called when an appointment,
 * call or prescription opens; a repeat within a minute is skipped (`force` reloads anyway).
 */
export async function loadAppointment(code: string, force = false): Promise<Appointment> {
  const known = useAppointments.getState().appointments.find((a) => a.id === code);
  if (!force && known && Date.now() - (fresh.get(code) ?? 0) < FRESH_MS) return known;
  const d = await api.get<ApiAppointmentDetail>(`doctor/appointments/${encodeURIComponent(code)}`);
  fresh.set(code, Date.now());
  const appt = toAppointment(d);
  setVisitReports(appt.id, (d.documents ?? []).map((r) => ({ id: r.id, kind: r.kind, title: r.title, sharedAt: r.sharedAt, viewed: Boolean(r.viewedAt) })));
  useAppointments.setState((s) => ({ appointments: s.appointments.some((a) => a.id === appt.id) ? s.appointments.map((a) => (a.id === appt.id ? appt : a)) : [...s.appointments, appt] }));
  if (d.patient.memberId !== null) {
    const id = String(d.patient.memberId);
    upsertPatientStub({ id, name: d.patient.name, age: d.patient.age, gender: d.patient.gender });
    if (d.medical) {
      const m = d.medical;
      useRecords.setState((s) => ({
        patients: s.patients.map((p) => (p.id === id ? { ...p, allergies: m.allergies, conditions: m.conditions, medications: m.medications, blood: m.bloodGroup ?? p.blood } : p)),
      }));
    }
  }
  return appt;
}

export async function loadAvailability(): Promise<void> {
  const s = await api.get<ApiSchedule>('doctor/availability');
  const week = toWeek(s);
  const offered = [...new Set(week.flatMap((d) => d.modes))];
  useAvailability.setState({
    week,
    duration: s.slotMinutes,
    // No break saved: none is shown (patients can book those hours), and saving keeps it that way.
    breakFrom: s.breakFrom ? from24(s.breakFrom) : '',
    breakTo: s.breakTo ? from24(s.breakTo) : '',
    // Audio is no longer offered (an older schedule's audio was dropped by toWeek).
    modesOffered: offered.length ? offered : [...OFFERED_MODES],
  });
  useAppointments.setState({ onDuty: s.onDuty });
}

export async function loadBlocks(): Promise<void> {
  const blocks = await api.get<ApiBlock[]>('doctor/blocks');
  useAvailability.setState({ blocked: blocks.map(toBlock) });
}

/** Everything the schedule screens show. */
export async function loadSchedule(): Promise<void> {
  await Promise.all([loadAppointments(), loadAvailability(), loadBlocks()]);
}

const EMPTY_WEEK: WorkingDay[] = DAYS.map(({ day, short }) => ({ day, short, on: false, sessions: [], modes: [] }));

registerDomain({
  name: 'schedule',
  load: loadSchedule,
  clear: () => {
    useAppointments.setState({ appointments: [], heldRequests: [], pendingActions: [], onDuty: false });
    useAvailability.setState({ week: EMPTY_WEEK, blocked: [] });
    useConsultation.setState({ drafts: {}, active: null });
  },
});
