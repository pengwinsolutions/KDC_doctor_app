import { services } from '../services';
import { LIVE } from '../services/config';
import { ServiceError } from '../services/errors';
import * as liveSchedule from '../services/live/flows-schedule';
import * as liveRecords from '../services/live/flows-records';
import { loadAppointment } from '../services/live/sync-schedule';
import * as liveAccount from '../services/live/flows-account';
import { unresolvedConflicts } from '../domain/allergy';
import type { Appointment, BankUpdate, Prescription } from '../types';
import { addDays, longDate, recordDate, shortDate, TODAY_KEY } from '../utils/date';
import type { BlockTimeForm, FollowUpForm } from '../validation/schemas';
import { useAppointments } from './appointments';
import { blockId, useAvailability } from './availability';
import { useBank } from './bank';
import { elapsedSeconds, useConsultation } from './consultation';
import { useDoctor } from './doctor';
import { useEarnings } from './earnings';
import { useNotifications } from './notifications';
import { nextPrescriptionId, usePrescriptions } from './prescriptions';
import { useRecords } from './records';
import { useSelection } from './selection';
import { affectedByBlock, blockedDayKeys } from './selectors';
import { showToast } from './toast';
import { isDutyLocked, useVerification } from './verification';

export const apptOf = (id: string) => useAppointments.getState().appointments.find((a) => a.id === id);

/* ------------------------------------------------------------ Schedule */

export function selectAppointment(apptId: string) {
  const a = apptOf(apptId);
  useSelection.getState().select({ apptId, patientId: a?.patientId ?? null, rxKey: apptId, viewRxId: null });
}

export function selectPatient(patientId: string) {
  useSelection.getState().select({ patientId, apptId: null, rxKey: null, viewRxId: null });
}

export async function loadSchedule() {
  if (LIVE) return liveSchedule.loadSchedule();
  useAppointments.getState().merge(await services.appointments.list());
}

/** Shown when an unverified doctor tries to go on duty: what to do next, not a server error. */
export function explainDutyLocked() {
  showToast('You can go on duty once you’re verified', 'info', 'Finish your registration and submit it for review. Patients can book you after our medical team approves it.');
}

/** Resolves true once the change is saved (false: refused, and the reason was shown). */
export async function setOnDuty(on: boolean): Promise<boolean> {
  if (on && isDutyLocked(useVerification.getState().status)) {
    explainDutyLocked();
    return false;
  }
  if (LIVE) return liveSchedule.setOnDuty(on);
  useAppointments.getState().setOnDuty(on).catch(() => undefined);
  return true;
}

/** A patient request has to be accepted before it behaves like a booked visit (demo only: the server has no accept step). */
export function acceptRequest(apptId: string) {
  if (LIVE) return;
  useAppointments.getState().acceptRequest(apptId);
}

/** Where tapping Join / Start lands, given the consultation mode. */
export const roomFor = (appt: Pick<Appointment, 'mode'>) => (appt.mode === 'clinic' ? 'dr-inperson' : 'dr-waiting-room');

/** Starts the clock and returns the screen the consultation happens on. */
export function beginConsultation(apptId: string): string {
  if (LIVE) return liveSchedule.beginConsultation(apptId);
  const appt = apptOf(apptId);
  selectAppointment(apptId);
  useAppointments.getState().patch(apptId, { status: 'in-progress', requested: false });
  useConsultation.getState().startCall(apptId);
  if (!appt) return 'dr-video-call';
  return appt.mode === 'audio' ? 'dr-audio-call' : appt.mode === 'clinic' ? 'dr-workspace' : 'dr-video-call';
}

/** The waiting room's Start: opens the consultation only once the server started it (null: it said why). */
export function startConsultation(apptId: string): Promise<string | null> {
  if (LIVE) return liveSchedule.startConsultation(apptId);
  return Promise.resolve(beginConsultation(apptId));
}

/** Resolves true once recorded (live: the server can refuse, e.g. too early, and its reason is shown). */
export async function markNoShow(apptId: string): Promise<boolean> {
  if (LIVE) return liveSchedule.markNoShow(apptId);
  const a = apptOf(apptId);
  if (!a) return false;
  useAppointments.getState().setStatus(apptId, 'no-show', 'Patient did not join').catch(() => undefined);
  useConsultation.getState().clearActive();
  return true;
}

/** Resolves true once the patient was reminded to join (live: by push and SMS, rate-limited by the server). */
export async function remindPatient(apptId: string): Promise<boolean> {
  if (LIVE) return liveSchedule.remindPatient(apptId);
  return Boolean(apptOf(apptId));
}

/** Resolves true once cancelled (live: the patient is refunded and told the reason). */
export async function cancelAppointment(apptId: string, reason?: string): Promise<boolean> {
  if (LIVE) return liveSchedule.cancelAppointment(apptId, reason);
  const a = apptOf(apptId);
  if (!a) return false;
  useAppointments.getState().setStatus(apptId, 'cancelled', reason || 'Cancelled by you').catch(() => undefined);
  return true;
}

/** Clinic visit: the patient is at the clinic. */
export async function markArrived(apptId: string): Promise<boolean> {
  if (LIVE) return liveSchedule.markArrived(apptId);
  if (!apptOf(apptId)) return false;
  useAppointments.getState().patch(apptId, { status: 'waiting' });
  return true;
}

/** Completes a consultation that needs no prescription (review, counselling, a clinic check). */
export async function completeWithoutPrescription(apptId: string): Promise<boolean> {
  if (LIVE) return liveSchedule.completeWithoutPrescription(apptId);
  if (!apptOf(apptId)) return false;
  useConsultation.getState().endCall();
  useAppointments.getState().patch(apptId, { status: 'completed' });
  return true;
}

export async function rescheduleAppointment(apptId: string, target: { key: string; label: string; time: string }): Promise<string | null> {
  if (LIVE) return liveSchedule.rescheduleAppointment(apptId, target);
  const state = useAppointments.getState();
  const clash = state.appointments.some(
    (a) => a.id !== apptId && a.dateKey === target.key && a.time.replace(/^0/, '') === target.time.replace(/^0/, '') && a.status !== 'cancelled',
  );
  if (clash) return 'You already have a patient at that time.';
  if (blockedDayKeys(useAvailability.getState().blocked).has(target.key)) return 'That day is blocked in your availability.';
  await state.reschedule(apptId, target);
  return null;
}

/** Resolves with how many patients were told (live: the server's count). */
export async function notifyRunningLate(): Promise<number> {
  if (LIVE) return liveSchedule.notifyRunningLate();
  await services.appointments.notifyRunningLate(22);
  useAppointments.getState().dismissAction('pa0');
  return 3;
}

export async function blockTime(form: BlockTimeForm) {
  if (LIVE) return liveSchedule.blockTime(form);
  const { fromKey, toKey, allDay, from, to, reason, note } = form;
  const affected = affectedByBlock(useAppointments.getState().appointments, { fromKey, toKey, allDay, from, to });
  const label = note.trim() || `${reason} block`;
  const date = fromKey === toKey ? longDate(fromKey) : `${shortDate(fromKey).split(' ')[0]} – ${shortDate(toKey)} ${toKey.slice(0, 4)}`;
  await useAvailability.getState().addBlock({
    id: blockId(),
    reason,
    label,
    date,
    time: allDay ? 'All day' : `${from} – ${to}`,
    fromKey,
    toKey,
    allDay,
    from: allDay ? undefined : from,
    to: allDay ? undefined : to,
    note: note.trim() || undefined,
  });
  affected.forEach((a) => useAppointments.getState().setStatus(a.id, 'cancelled', `Cancelled — you blocked ${date}`).catch(() => undefined));
  if (affected.length) {
    useNotifications.getState().add({ category: 'Appointments', title: 'Patients notified of your block', body: `${affected.length} appointments moved · next available slots offered` });
  }
  return affected;
}

/* ------------------------------------------------------- Prescriptions */

export function openPrescriptionForPatient(patientId: string) {
  if (LIVE) return liveRecords.openPrescriptionForPatient(patientId);
  const key = `pt:${patientId}`;
  useSelection.getState().select({ patientId, rxKey: key, viewRxId: null });
  usePrescriptions.getState().ensureDraft(key, { patientId });
  return key;
}

/**
 * "New prescription" from a patient, a report or a reminder. Live: a prescription is written inside
 * the patient's consultation (the server refuses to issue one without), so without one in progress
 * this explains that instead of opening a draft that could never be sent. True: the draft is open.
 */
export function startPrescriptionFor(patientId: string): boolean {
  if (LIVE && !liveRecords.hasConsultationFor(patientId)) {
    showToast('Prescriptions are written during a consultation', 'info', 'Start this patient’s consultation, then write the prescription from it.');
    return false;
  }
  openPrescriptionForPatient(patientId);
  return true;
}

/** Makes sure a prescription draft exists for the consultation being written. */
export function ensureRxDraft(key: string) {
  if (LIVE) return liveRecords.ensureRxDraft(key);
  const appt = apptOf(key);
  if (appt) {
    const diagnosis = useConsultation.getState().draftFor(key).diagnosis;
    usePrescriptions.getState().ensureDraft(key, { patientId: appt.patientId, apptId: appt.id, diagnosis });
  }
}

/** Points the next screen at this prescription's own visit, whatever was selected meanwhile. */
export function selectRx(key: string) {
  const rx = usePrescriptions.getState().drafts[key];
  useSelection.getState().select({ rxKey: key, viewRxId: null, ...(rx?.apptId ? { apptId: rx.apptId, patientId: rx.patientId } : {}) });
}

/** A prescription for a visit that is already closed: a corrected one after a withdrawal, or one never sent. True: the draft is open. */
export async function writePrescriptionFor(apptId: string): Promise<boolean> {
  if (LIVE && !apptOf(apptId)) {
    try {
      await loadAppointment(apptId);
    } catch (e) {
      showToast(e instanceof ServiceError ? e.message : 'Couldn’t open the consultation. Try again.', 'critical');
      return false;
    }
  }
  selectAppointment(apptId);
  ensureRxDraft(apptId);
  return true;
}

export type SendResult =
  | { ok: true; rx: Prescription }
  | { ok: false; reason: 'missing' | 'empty' | 'failed' }
  | { ok: false; reason: 'allergy'; unresolved: ReturnType<typeof unresolvedConflicts> };

/** The allergy gate runs here too, so no path can send past an unresolved conflict. */
export async function sendPrescription(key: string): Promise<SendResult> {
  if (LIVE) return liveRecords.sendPrescription(key);
  const rxState = usePrescriptions.getState();
  const rx = rxState.drafts[key];
  if (!rx) return { ok: false, reason: 'missing' };
  if (rx.medicines.length === 0) return { ok: false, reason: 'empty' };
  const records = useRecords.getState();
  const patient = records.patientById(rx.patientId);
  const unresolved = unresolvedConflicts(rx.medicines, patient.allergies);
  if (unresolved.length) return { ok: false, reason: 'allergy', unresolved };

  try {
    await services.prescriptions.send(rx);
  } catch {
    rxState.updateDraft(key, { status: 'failed' });
    return { ok: false, reason: 'failed' };
  }

  const issuedId = rxState.docs[rx.id] ? nextPrescriptionId() : rx.id;
  const sent: Prescription = { ...rx, id: issuedId, status: 'sent' };
  rxState.addSent(sent, {
    id: issuedId,
    patientId: rx.patientId,
    date: rx.date,
    title: rx.diagnosis[0] ?? 'Prescription',
    items: rx.medicines.length,
    status: 'active',
  });

  const appt = rx.apptId ? apptOf(rx.apptId) : undefined;
  const active = useConsultation.getState().active;
  const seconds = active && appt && active.apptId === appt.id ? elapsedSeconds(active, Date.now()) : 0;
  records.addHistory({
    id: `h-${issuedId}`,
    patientId: rx.patientId,
    date: recordDate(TODAY_KEY),
    mode: appt?.mode ?? 'clinic',
    summary: rx.diagnosis[0] ?? 'Prescription issued',
    duration: `${Math.max(1, Math.round(seconds / 60))} min`,
    rxId: issuedId,
  });
  records.patchPatient(rx.patientId, { lastConsult: recordDate(TODAY_KEY), consults: patient.consults + 1 });

  if (appt && appt.status !== 'completed') {
    useAppointments.getState().setStatus(appt.id, 'completed').catch(() => undefined);
    useEarnings.getState().recordConsultation({ apptId: appt.id, patient: patient.name, mode: appt.mode, fee: appt.fee });
  }
  useConsultation.getState().endCall();
  if (patient.name === 'Sunita Rao') useAppointments.getState().dismissAction('pa1');
  return { ok: true, rx: sent };
}

/**
 * Withdraws an issued prescription with the doctor's reason. The server tells the pharmacy not to
 * dispense it and notifies the patient. The consultation's slot is freed, so a corrected
 * prescription can be written for the same consultation.
 */
export async function withdrawPrescription(id: string, reason: string): Promise<boolean> {
  const rx = usePrescriptions.getState().docs[id];
  if (!rx || rx.status !== 'sent' || rx.cancelled) return false;
  try {
    await services.prescriptions.cancel(id, reason);
  } catch (e) {
    showToast(e instanceof ServiceError ? e.message : 'Couldn’t withdraw the prescription. Try again.', 'critical');
    return false;
  }
  // Keep showing this prescription (now withdrawn) on the screen that is open.
  useSelection.getState().select({ viewRxId: id });
  usePrescriptions.setState((s) => {
    const drafts = { ...s.drafts };
    if (drafts[rx.key]?.id === id) delete drafts[rx.key];
    return {
      docs: { ...s.docs, [id]: { ...rx, cancelled: { at: new Date().toISOString(), reason: reason.trim() } } },
      summaries: s.summaries.map((x) => (x.id === id ? { ...x, status: 'cancelled' as const } : x)),
      drafts,
    };
  });
  if (LIVE) void liveRecords.reloadPrescriptions();
  return true;
}

/** Confirms the follow-up, placing it on the calendar when one is required. */
export function scheduleFollowUp(key: string, form: FollowUpForm, dateKey?: string) {
  if (LIVE) return liveRecords.scheduleFollowUp(key, form, dateKey);
  const state = usePrescriptions.getState();
  const rx = state.drafts[key];
  if (!rx) return;
  const followUp = { required: form.required, date: form.date, mode: form.mode, note: form.note, scheduled: form.required };
  state.updateDraft(key, { followUp });
  if (!form.required) return;
  const targetKey = dateKey ?? addDays(TODAY_KEY, 28);
  const fee = useDoctor.getState().fee(form.mode);
  useAppointments.getState().addAppointment({
    id: `KDC-AP-${Date.now().toString().slice(-5)}`,
    patientId: rx.patientId,
    mode: form.mode,
    time: '10:00 AM',
    endTime: '10:15 AM',
    date: longDate(targetKey),
    dateKey: targetKey,
    status: 'upcoming',
    reason: form.note || 'Follow-up review',
    fee,
    isFollowUp: true,
  });
  const records = useRecords.getState();
  records.patchPatient(rx.patientId, { nextAppointment: form.date, followUpDue: false });
  if (records.patientById(rx.patientId).name === 'Lakshmi Narayan') useAppointments.getState().dismissAction('pa3');
}

/* ----------------------------------------------------------------- Bank */

export type BankSaveResult = 'verifying' | 'name-mismatch';

/** Bank rejects a credit when the holder differs from the PAN name, so the payout fails. */
export async function saveBankDetails(update: BankUpdate): Promise<BankSaveResult> {
  if (LIVE) return liveAccount.saveBankDetails(update);
  const bank = useBank.getState();
  const panHolder = bank.bank.panHolder;
  await bank.update(update);
  const earnings = useEarnings.getState();
  if (update.holder.trim().toLowerCase() !== panHolder.trim().toLowerCase()) {
    const b = useBank.getState().bank;
    earnings.failPayout({
      amount: earnings.payout.available,
      attempted: `${recordDate(TODAY_KEY)}, 6:30 PM`,
      account: `${b.name.split(' ')[0]} •••• ${b.account.slice(-4)}`,
      reason: 'Name mismatch',
    });
    return 'name-mismatch';
  }
  earnings.clearFailedPayout();
  return 'verifying';
}
