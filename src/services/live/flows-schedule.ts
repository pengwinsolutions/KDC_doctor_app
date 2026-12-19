/**
 * Live versions of the schedule flows in store/flows.ts (same names and signatures).
 * Each asks the server to do it and then reloads what changed, instead of changing
 * the stores by itself: the server's rules (refunds, notices, blocks cancelling
 * appointments, no-show timing) decide.
 */
import type { Appointment } from '../../types';
import type { BlockTimeForm } from '../../validation/schemas';
import { joinableMedia, useCallMedia, type MediaCredentials } from '../../call/media';
import { useAppointments } from '../../store/appointments';
import { useConsultation } from '../../store/consultation';
import { useSelection } from '../../store/selection';
import { showToast } from '../../store/toast';
import { clinicMinutesOfDay, minutesOf, TODAY_KEY } from '../../utils/date';
import { ServiceError } from '../errors';
import { addBlockLive } from './availability';
import { api } from './http';
import { creditAfterClose } from './sync-account';
import { loadAppointments, loadBlocks, loadSchedule as loadAll } from './sync-schedule';

const apptOf = (id: string) => useAppointments.getState().appointments.find((a) => a.id === id);
const messageOf = (e: unknown, fallback: string) => (e instanceof ServiceError || e instanceof Error ? e.message : fallback);
const refresh = () => loadAppointments().catch(() => undefined);

export async function loadSchedule() {
  await loadAll();
}

/** "On duty" is the server's; the switch moves at once and goes back if the server says no. Resolves true once saved. */
export async function setOnDuty(on: boolean): Promise<boolean> {
  const before = useAppointments.getState().onDuty;
  useAppointments.setState({ onDuty: on });
  try {
    await api.put('doctor/duty', { onDuty: on });
    return true;
  } catch (e) {
    useAppointments.setState({ onDuty: before });
    showToast(messageOf(e, 'Couldn’t change your duty status'), 'critical');
    return false;
  }
}

type StartReply = { session?: { startedAt: string | null }; media?: MediaCredentials | null; mediaUnavailableReason?: string | null };

const startOnServer = (apptId: string) => api.post<StartReply>(`doctor/consultations/${encodeURIComponent(apptId)}/start`, {});

/** The consultation is open on the phone: selected, in progress, its call clock running. */
function openLocally(apptId: string) {
  const appt = apptOf(apptId);
  useSelection.getState().select({ apptId, patientId: appt?.patientId ?? null, rxKey: apptId, viewRxId: null });
  useAppointments.getState().patch(apptId, { status: 'in-progress', requested: false });
  useConsultation.getState().startCall(apptId);
}

/** The server's answer to a start: the call credentials, and its clock. */
function adoptStart(apptId: string, r: StartReply | undefined) {
  // The call screens join with these (clinic visits have none, and no notice either).
  // Credentials for another provider (or none) leave the screens' "isn't connected" notice.
  const media = joinableMedia(r?.media);
  const notice = r?.mediaUnavailableReason ?? (r?.media && !media ? 'Calls aren’t available in this version of the app. Notes and the prescription still work.' : null);
  useCallMedia.getState().set(apptId, media, notice);
  // A rejoin carries on the server's clock (the phone's started again from zero).
  const started = r?.session?.startedAt ? Date.parse(r.session.startedAt) : NaN;
  if (Number.isFinite(started)) useConsultation.setState((s) => (s.active?.apptId === apptId ? { active: { ...s.active, startedAt: started } } : s));
}

const screenOf = (appt: Appointment | undefined) => (!appt ? 'dr-video-call' : appt.mode === 'audio' ? 'dr-audio-call' : appt.mode === 'clinic' ? 'dr-workspace' : 'dr-video-call');

/**
 * Starts (or rejoins) the consultation on the server: the appointment becomes in
 * progress, and the server returns the call credentials (VideoSDK) the call screens
 * join with. Returns the screen the consultation happens on.
 */
export function beginConsultation(apptId: string): string {
  const appt = apptOf(apptId);
  openLocally(apptId);
  startOnServer(apptId).then((r) => {
    adoptStart(apptId, r);
    refresh();
  }, (e) => {
    showToast(messageOf(e, 'Couldn’t start the consultation'), 'critical');
    refresh();
  });
  return screenOf(appt);
}

/**
 * The waiting room's Start: asks the server first, and opens the consultation only if it
 * started (not for one that was cancelled meanwhile, or before the waiting room opens).
 * Returns the screen to open, or null (the reason was shown).
 */
export async function startConsultation(apptId: string): Promise<string | null> {
  let r: StartReply;
  try {
    r = await startOnServer(apptId);
  } catch (e) {
    showToast(messageOf(e, 'Couldn’t start the consultation'), 'critical');
    refresh();
    return null;
  }
  const appt = apptOf(apptId);
  openLocally(apptId);
  adoptStart(apptId, r);
  refresh();
  return screenOf(appt);
}

/** Clinic visit: the patient is at the clinic (on the server, the appointment moves to "waiting"). */
export async function markArrived(apptId: string): Promise<boolean> {
  const before = apptOf(apptId)?.status;
  useAppointments.getState().patch(apptId, { status: 'waiting' });
  try {
    await api.post(`doctor/consultations/${encodeURIComponent(apptId)}/arrived`, {});
    refresh();
    return true;
  } catch (e) {
    if (before) useAppointments.getState().patch(apptId, { status: before });
    showToast(messageOf(e, 'Couldn’t mark the patient as arrived'), 'critical');
    return false;
  }
}

/**
 * Completes a consultation that needs no prescription (a review, counselling, a clinic check).
 * Ends the call if one is open; the notes saved so far stay on the record.
 */
export async function completeWithoutPrescription(apptId: string): Promise<boolean> {
  try {
    await api.post(`doctor/consultations/${encodeURIComponent(apptId)}/complete`, {});
    useConsultation.getState().endCall();
    useAppointments.getState().patch(apptId, { status: 'completed' });
    refresh();
    void creditAfterClose(apptId);
    return true;
  } catch (e) {
    showToast(messageOf(e, 'Couldn’t complete the consultation'), 'critical');
    return false;
  }
}

/**
 * The server allows it from Settings → noShowAfterMinutes after the start, if the consultation never
 * began (and refuses it, with the reason, otherwise). Resolves true only once the server recorded it.
 */
export async function markNoShow(apptId: string): Promise<boolean> {
  if (!apptOf(apptId)) return false;
  try {
    await api.post(`doctor/appointments/${encodeURIComponent(apptId)}/no-show`, {});
  } catch (e) {
    showToast(messageOf(e, 'Couldn’t mark the no-show'), 'critical');
    await refresh();
    return false;
  }
  useConsultation.getState().clearActive();
  await refresh();
  return true;
}

/** Push and SMS asking the patient to join; the server refuses it while they're in the room, or again within a few minutes (and says why). */
export async function remindPatient(apptId: string): Promise<boolean> {
  try {
    await api.post(`doctor/consultations/${encodeURIComponent(apptId)}/remind-patient`, {});
  } catch (e) {
    showToast(messageOf(e, 'Couldn’t send the reminder'), 'critical');
    return false;
  }
  return true;
}

/** The patient is refunded in full and told (with the doctor's reason). Resolves true once the server cancelled it. */
export async function cancelAppointment(apptId: string, reason = 'Cancelled by the doctor'): Promise<boolean> {
  if (!apptOf(apptId)) return false;
  try {
    await api.post(`doctor/appointments/${encodeURIComponent(apptId)}/cancel`, { reason });
  } catch (e) {
    showToast(messageOf(e, 'Couldn’t cancel the appointment'), 'critical');
    await refresh();
    return false;
  }
  await refresh();
  return true;
}

/** Any free, unblocked future time; the server says why not otherwise. */
export async function rescheduleAppointment(apptId: string, target: { key: string; label: string; time: string }): Promise<string | null> {
  const m = minutesOf(target.time);
  const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  try {
    await api.post(`doctor/appointments/${encodeURIComponent(apptId)}/reschedule`, { date: target.key, time });
  } catch (e) {
    return messageOf(e, 'Couldn’t move the appointment');
  }
  await refresh();
  return null;
}

/** How far behind the first of today's patients who should have been seen by now is. */
export function minutesBehind(now = new Date()): number {
  const nowMin = clinicMinutesOfDay(now);
  const overdue = useAppointments.getState().appointments.filter((a) => a.dateKey === TODAY_KEY && a.status === 'upcoming' && minutesOf(a.time) < nowMin);
  if (!overdue.length) return 15;
  return Math.min(120, Math.max(5, Math.round((nowMin - Math.min(...overdue.map((a) => minutesOf(a.time)))) / 5) * 5));
}

/**
 * Tells today's waiting patients the doctor is running late (the server notifies them).
 * Resolves with how many patients the server actually told.
 */
export async function notifyRunningLate(): Promise<number> {
  const r = await api.put<{ appointments?: unknown[] } | undefined>('doctor/running-late', { minutes: minutesBehind() });
  useAppointments.getState().dismissAction('pa0');
  await refresh();
  return Array.isArray(r?.appointments) ? r.appointments.length : 0;
}

/**
 * Time off. The server cancels and refunds the appointments inside it and notifies
 * those patients; the affected ones are returned for the confirmation screen.
 */
export async function blockTime(form: BlockTimeForm): Promise<Appointment[]> {
  const { fromKey, toKey, allDay, from, to, reason, note } = form;
  const result = await addBlockLive({
    id: '',
    reason,
    label: note.trim() || `${reason} block`,
    date: '',
    time: '',
    fromKey,
    toKey,
    allDay,
    ...(allDay ? {} : { from, to }),
    ...(note.trim() ? { note: note.trim() } : {}),
  });
  const before = useAppointments.getState().appointments;
  const affected = before.filter((a) => result.cancelledAppointments.includes(a.id));
  await Promise.all([loadBlocks(), refresh()]);
  return affected;
}
