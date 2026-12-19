/**
 * Live: patients, their records, lab reports and prescriptions, from the backend into
 * useRecords and usePrescriptions.
 *
 * - The patient list (GET /doctor/patients) loads with the rest of the app. It holds the
 *   patients whose record is shared with this doctor (a confirmed booking shares it).
 * - A patient's detail and reports load when the patient is opened (`loadPatient`). Every
 *   such read is logged on the server as an access to that record.
 * - The lab-report inbox (GET /doctor/reports): released reports of every patient sharing
 *   their record, so the "awaiting review" count and list don't depend on opening each one
 *   (`loadReportInbox`; the server logs it as an access too).
 * - Prescriptions: the doctor's list (GET /doctor/prescriptions); one in full on demand.
 */
import type { ConsultationHistoryEntry, Mode, Patient, PrescribedMedicine, Prescription, PrescriptionSummary, Report, ReportDetail, ReportResult } from '../../types';
import { useRecords } from '../../store/records';
import { usePrescriptions } from '../../store/prescriptions';
import { clockOf, localTodayKey, longDate, recordDate } from '../../utils/date';
import { api } from './http';
import { registerDomain } from './sync';

/* ------------------------------------------------------------------ Shapes */

interface ApiPatientRow {
  memberId: number;
  name: string;
  age: number | null;
  gender: string | null;
  bloodGroup: string | null;
  conditions: string[];
  allergies: string[];
  consults: number;
  lastSeen: string | null;
  next: string | null;
}

interface ApiPatient {
  memberId: number;
  name: string;
  age: number | null;
  gender: string | null;
  bloodGroup: string | null;
  city: string | null;
  mobile: string | null;
  patientSince: string | null;
  medical: { allergies: string[]; conditions: string[]; medications?: string[] };
  consults: number;
  lastConsultation: string | null;
  nextConsultation: { code: string; startsAt: string; mode: Mode } | null;
  history: { appointmentCode: string; date: string; mode: Mode; durationMin: number; summary: string | null; prescriptionCode: string | null }[];
  prescriptions: { code: string; status: string; issuedAt: string | null; diagnosis: string[] }[];
  documents?: { id: number; kind: string | null; title: string | null; createdAt: string | null }[];
}

interface ApiReport {
  code: string;
  name: string;
  category: 'blood' | 'imaging' | 'other';
  status: string;
  lab: string | null;
  memberId: number;
  collectedAt: string | null;
  reportedAt: string | null;
  flagged: number;
  params: number;
  reviewedByYou?: boolean;
}

interface ApiReportDetail extends ApiReport {
  pathologist: string | null;
  summary: string | null;
  results: { name: string; value: string; unit: string | null; range: string | null; flag: 'normal' | 'borderline' | 'high' | 'low' | 'critical' }[];
  files?: { fileId: number; kind: string | null; pages: number | null; primary: boolean }[];
  reviews: { doctor: { code: string; name: string }; note: string | null }[];
}

export interface ApiPrescription {
  pharmacy?: { name: string; address: string | null; matchedBy: string; status: 'new' | 'viewed' | 'dispensed' | 'withdrawn' } | null;
  code: string;
  status: 'draft' | 'issued' | 'cancelled';
  active: boolean;
  appointmentCode: string;
  mode: Mode;
  patient: { memberId: number | null; name: string | null };
  diagnosis: string[];
  items: { medicineCode?: string | null; name: string; strength: string | null; generic: string; dosage: string; frequency: string; duration: string; food: string | null; instructions: string | null; allergyOverride: { allergens: string[]; reason: string; at: string } | null }[];
  advice: string[];
  investigations: string[];
  followUp: { required: boolean; date: string | null; mode: Mode | null; note: string | null };
  issuedAt: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
}

/* ----------------------------------------------------------------- Mapping */

const dayOf = (iso: string | null | undefined) => (iso ? recordDate(localTodayKey(new Date(iso))) : '');
const gender = (g: string | null): Patient['gender'] => (g === 'female' ? 'Female' : g === 'male' ? 'Male' : g === 'other' ? 'Other' : '');
const CATEGORY: Record<ApiReport['category'], Report['category']> = { blood: 'Blood Tests', imaging: 'Imaging', other: 'Other' };
/** Each server flag as itself; one this app doesn't know reads as unknown, never as normal. */
const FLAG: Record<ApiReportDetail['results'][number]['flag'], ReportResult['flag']> = { normal: 'normal', borderline: 'borderline', high: 'high', low: 'low', critical: 'critical' };
export const flagOf = (flag: string): ReportResult['flag'] => (Object.prototype.hasOwnProperty.call(FLAG, flag) ? FLAG[flag as keyof typeof FLAG] : 'unknown');

function nextLabel(iso: string | null): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  const key = localTodayKey(d);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  return `${key === localTodayKey() ? 'Today' : longDate(key)}, ${time}`;
}

export function toPatient(r: ApiPatientRow, known?: Patient): Patient {
  return {
    ...(known ?? { mobileMasked: '', city: '', since: '' }),
    id: String(r.memberId),
    name: r.name,
    age: r.age ?? null,
    gender: gender(r.gender),
    blood: r.bloodGroup ?? '—',
    conditions: r.conditions ?? [],
    allergies: r.allergies ?? [],
    lastConsult: dayOf(r.lastSeen) || '—',
    nextAppointment: nextLabel(r.next),
    consults: r.consults,
  } as Patient;
}

function toReport(r: ApiReport, note?: string): Report {
  return {
    id: r.code,
    name: r.name,
    category: CATEGORY[r.category] ?? 'Other',
    date: dayOf(r.reportedAt),
    lab: r.lab ?? '',
    status: r.reviewedByYou ? 'reviewed' : 'ready',
    flagged: r.flagged,
    params: r.params,
    patientId: String(r.memberId),
    ...(note ? { note } : {}),
  };
}

function toReportDetail(r: ApiReportDetail): ReportDetail {
  return {
    id: r.code,
    name: r.name,
    patientId: String(r.memberId),
    lab: r.lab ?? '',
    collected: dayOf(r.collectedAt),
    reported: dayOf(r.reportedAt),
    pathologist: r.pathologist ?? '',
    summary: r.summary ?? '',
    results: r.results.map((x) => ({ name: x.name, value: x.value, unit: x.unit ?? '', range: x.range ?? '', flag: flagOf(x.flag) })),
    files: (r.files ?? []).map((f) => ({ id: f.fileId, kind: f.kind, primary: f.primary })),
  };
}

/** Where the app downloads a report file and a patient's document (behind the doctor's sign-in). */
export const reportFilePath = (code: string, fileId: number) => `doctor/reports/${encodeURIComponent(code)}/files/${fileId}`;
export const patientDocumentPath = (patientId: string, docId: number) => `doctor/patients/${encodeURIComponent(patientId)}/documents/${docId}/content`;

export function toPrescription(p: ApiPrescription): Prescription {
  const medicines: PrescribedMedicine[] = p.items.map((i) => ({
    name: i.name,
    strength: i.strength ?? '',
    ...(i.medicineCode ? { medicineCode: i.medicineCode } : {}),
    ...(i.generic ? { generic: i.generic } : {}),
    dosage: i.dosage,
    frequency: i.frequency,
    duration: i.duration,
    food: i.food ?? '',
    instructions: i.instructions ?? '',
    ...(i.allergyOverride ? { allergyOverride: { allergens: i.allergyOverride.allergens, reason: i.allergyOverride.reason, at: i.allergyOverride.at } } : {}),
  }));
  return {
    key: p.appointmentCode,
    id: p.code,
    patientId: p.patient.memberId ? String(p.patient.memberId) : '',
    apptId: p.appointmentCode,
    date: dayOf(p.issuedAt) || recordDate(localTodayKey()),
    time: p.issuedAt ? clockOf(p.issuedAt) : undefined,
    diagnosis: p.diagnosis,
    medicines,
    advice: p.advice,
    investigations: p.investigations,
    followUp: { required: p.followUp.required, date: p.followUp.date ? longDate(p.followUp.date) : '', mode: p.followUp.mode ?? 'video', note: p.followUp.note ?? '', scheduled: p.followUp.required },
    status: p.status === 'draft' ? 'draft' : 'sent',
    ...(p.mode ? { mode: p.mode } : {}),
    ...(p.pharmacy ? { pharmacy: { name: p.pharmacy.name, address: p.pharmacy.address, matchedBy: p.pharmacy.matchedBy, status: p.pharmacy.status } } : {}),
    ...(p.status === 'cancelled' ? { cancelled: { at: p.cancelledAt ?? null, reason: p.cancelReason ?? null } } : {}),
  };
}

const toSummary = (p: ApiPrescription): PrescriptionSummary => ({
  id: p.code,
  patientId: p.patient.memberId ? String(p.patient.memberId) : '',
  date: dayOf(p.issuedAt),
  title: p.diagnosis[0] ?? 'Prescription',
  items: p.items.length,
  status: p.status === 'cancelled' ? 'cancelled' : p.active ? 'active' : 'completed',
});

/* ----------------------------------------------------------------- Loaders */

async function pages<T>(path: string, limit = 100, max = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; out.length < max; page++) {
    const r = await api.get<{ rows: T[]; total: number }>(`${path}${path.includes('?') ? '&' : '?'}page=${page}&limit=${limit}`);
    out.push(...r.rows);
    if (out.length >= r.total || !r.rows.length) break;
  }
  return out;
}

/** The patients shared with this doctor, and which are due a follow-up. */
export async function loadPatients(): Promise<void> {
  const [rows, followUps] = await Promise.all([pages<ApiPatientRow>('doctor/patients?filter=all'), pages<ApiPatientRow>('doctor/patients?filter=followup')]);
  const due = new Set(followUps.map((r) => r.memberId));
  const before = new Map(useRecords.getState().patients.map((p) => [p.id, p]));
  const shared = rows.map((r) => ({ ...toPatient(r, before.get(String(r.memberId))), followUpDue: due.has(r.memberId) }));
  const ids = new Set(shared.map((p) => p.id));
  // Patients on the schedule whose record isn't shared (any more) keep their name from the
  // appointment, without clinical details. Replacing the list outright blanked them.
  const scheduled = [...before.values()]
    .filter((p) => !ids.has(p.id))
    .map((p) => ({ ...p, blood: '—', mobileMasked: '', city: '', conditions: [], allergies: [], followUpDue: false }));
  useRecords.setState({ patients: [...shared, ...scheduled] });
}

/**
 * One patient in full: contact, history, reports. Called when the doctor opens the patient
 * (each read is logged on the server). Replaces that patient's history and reports.
 */
export async function loadPatient(id: string): Promise<void> {
  const memberId = Number(id);
  if (!Number.isInteger(memberId) || memberId <= 0) return;
  const [p, reports] = await Promise.all([api.get<ApiPatient>(`doctor/patients/${memberId}`), api.get<ApiReport[]>(`doctor/patients/${memberId}/reports`)]);
  useRecords.setState((s) => {
    const existing = s.patients.find((x) => x.id === id);
    const patient: Patient = {
      ...(existing ?? toPatient({ memberId, name: p.name, age: p.age, gender: p.gender, bloodGroup: p.bloodGroup, conditions: [], allergies: [], consults: 0, lastSeen: null, next: null })),
      name: p.name,
      age: p.age ?? null,
      gender: gender(p.gender),
      blood: p.bloodGroup ?? '—',
      city: p.city ?? '',
      mobileMasked: p.mobile ?? '',
      since: p.patientSince ? new Date(p.patientSince).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '',
      conditions: p.medical.conditions,
      allergies: p.medical.allergies,
      medications: p.medical.medications ?? [],
      consults: p.consults,
      lastConsult: dayOf(p.lastConsultation) || '—',
      nextAppointment: p.nextConsultation ? nextLabel(p.nextConsultation.startsAt) : undefined,
      documents: p.documents?.length ?? 0,
      prescriptions: (p.prescriptions ?? []).map((r) => ({ id: r.code, date: dayOf(r.issuedAt), diagnosis: r.diagnosis ?? [], cancelled: r.status === 'cancelled' })),
      documentFiles: (p.documents ?? []).map((d) => ({ id: d.id, title: d.title?.trim() || 'Document', kind: d.kind ? d.kind.charAt(0).toUpperCase() + d.kind.slice(1).replace(/_/g, ' ') : '', date: dayOf(d.createdAt) })),
    };
    const history: ConsultationHistoryEntry[] = p.history.map((h) => ({
      id: `h-${h.appointmentCode}`,
      patientId: id,
      date: recordDate(h.date),
      mode: h.mode,
      summary: h.summary ?? 'Consultation',
      duration: `${Math.max(1, h.durationMin)} min`,
      rxId: h.prescriptionCode ?? '',
    }));
    const notes = new Map(s.reports.filter((r) => r.patientId === id && r.note).map((r) => [r.id, r.note!]));
    return {
      patients: existing ? s.patients.map((x) => (x.id === id ? patient : x)) : [...s.patients, patient],
      history: [...history, ...s.history.filter((h) => h.patientId !== id)],
      reports: [...reports.map((r) => toReport(r, notes.get(r.code))), ...s.reports.filter((r) => r.patientId !== id)],
    };
  });
}

interface ApiInboxReport extends ApiReport {
  patient: { memberId: number; name: string };
}

/**
 * The lab-report inbox: released reports of every patient who shares their record, newest
 * first (paged, the server allows 50 a page). Merged into the reports list: these replace
 * what was known of the same reports (keeping a review note), the rest stay.
 */
export async function loadReportInbox(): Promise<void> {
  const rows = await pages<ApiInboxReport>('doctor/reports?status=ready', 50, 500);
  const codes = new Set(rows.map((r) => r.code));
  useRecords.setState((s) => {
    const notes = new Map(s.reports.filter((r) => r.note).map((r) => [r.id, r.note!]));
    return { reports: [...rows.map((r) => toReport(r, notes.get(r.code))), ...s.reports.filter((r) => !codes.has(r.id))] };
  });
}

/** One report with its results (on open). */
export async function loadReport(code: string): Promise<void> {
  const r = await api.get<ApiReportDetail>(`doctor/reports/${encodeURIComponent(code)}`);
  const mine = r.reviews.find((x) => r.reviewedByYou && x.note)?.note ?? undefined;
  useRecords.setState((s) => ({
    reportDetails: { ...s.reportDetails, [r.code]: toReportDetail(r) },
    reports: [toReport(r, mine), ...s.reports.filter((x) => x.id !== r.code)],
  }));
}

/** The doctor's issued (and cancelled) prescriptions, newest first, as summaries and full documents. */
export async function loadPrescriptions(): Promise<void> {
  const rows = await pages<ApiPrescription>('doctor/prescriptions?scope=all', 50, 500);
  const issued = rows.filter((r) => r.status !== 'draft');
  usePrescriptions.setState((s) => ({
    summaries: issued.map(toSummary),
    docs: { ...Object.fromEntries(issued.map((r) => [r.code, toPrescription(r)])), ...Object.fromEntries(Object.entries(s.docs).filter(([k]) => !issued.some((r) => r.code === k))) },
  }));
}

/** One prescription in full (viewing an older one). */
export async function loadPrescription(code: string): Promise<Prescription> {
  const p = toPrescription(await api.get<ApiPrescription>(`doctor/prescriptions/${encodeURIComponent(code)}`));
  usePrescriptions.setState((s) => ({ docs: { ...s.docs, [p.id]: p } }));
  return p;
}

/**
 * A patient seen through an appointment but not (yet) in the shared list: the schedule
 * sync adds what the appointment says, so names show instead of blanks.
 */
export function upsertPatientStub(stub: { id: string; name: string; age?: number | null; gender?: string | null }) {
  useRecords.setState((s) =>
    s.patients.some((p) => p.id === stub.id)
      ? s
      : {
          patients: [
            ...s.patients,
            { id: stub.id, name: stub.name, age: stub.age ?? null, gender: gender(stub.gender ?? null), blood: '—', mobileMasked: '', city: '', conditions: [], allergies: [], lastConsult: '—', consults: 0, since: '' },
          ],
        },
  );
}

registerDomain({
  name: 'records',
  async load() {
    await Promise.all([loadPatients(), loadPrescriptions(), loadReportInbox()]);
  },
  clear() {
    useRecords.setState({ patients: [], reports: [], history: [], reportDetails: {} });
    usePrescriptions.setState({ drafts: {}, docs: {}, summaries: [] });
  },
});
