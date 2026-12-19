/** 'audio' stays only so past audio appointments still render: new consultations are video or in-person. */
export type Mode = 'video' | 'audio' | 'clinic';
export type OfferedMode = Exclude<Mode, 'audio'>;
/** The consultation types a doctor can offer, price, schedule or filter by. */
export const OFFERED_MODES: OfferedMode[] = ['video', 'clinic'];
export type ApptStatus = 'waiting' | 'upcoming' | 'in-progress' | 'completed' | 'cancelled' | 'no-show';

export interface Patient {
  id: string;
  name: string;
  /** null: not recorded. */
  age: number | null;
  /** '' : not recorded. */
  gender: 'Male' | 'Female' | 'Other' | '';
  photo?: string;
  blood: string;
  mobileMasked: string;
  city: string;
  conditions: string[];
  allergies: string[];
  /** Live: what the patient takes now (from their medical profile, once an appointment or the record is opened). */
  medications?: string[];
  lastConsult: string;
  nextAppointment?: string;
  consults: number;
  since: string;
  followUpDue?: boolean;
  /** Live: documents the patient has shared (known once the record is opened). */
  documents?: number;
  /** Live: those documents, to open (GET doctor/patients/:id/documents/:docId/content). */
  documentFiles?: PatientDocument[];
  /** Live: prescriptions this doctor gave them before (known once the record is opened). */
  prescriptions?: { id: string; date: string; diagnosis: string[]; cancelled: boolean }[];
}

export interface PatientDocument {
  id: number;
  title: string;
  kind: string;
  date: string;
}

export interface Appointment {
  id: string;
  patientId: string;
  mode: Mode;
  time: string;
  endTime: string;
  date: string;
  /** Calendar day as YYYY-MM-DD; `date` is the display string. */
  dateKey: string;
  status: ApptStatus;
  reason: string;
  fee: number;
  isFollowUp: boolean;
  clinicRoom?: string;
  /** A patient request that needs accepting before it can be joined. */
  requested?: boolean;
  /** Live: the call has ended; finish the notes or prescription to complete the visit. */
  awaitingNotes?: boolean;
}

export type ReportStatus = 'ready' | 'pending' | 'reviewed';

export interface Report {
  id: string;
  name: string;
  category: 'Blood Tests' | 'Imaging' | 'Other';
  date: string;
  lab: string;
  status: ReportStatus;
  flagged: number;
  params: number;
  patientId?: string;
  note?: string;
}

export interface ReportResult {
  name: string;
  value: string;
  unit: string;
  range: string;
  /** `unknown`: the server sent a flag this app doesn't know; never shown as normal. */
  flag: 'normal' | 'borderline' | 'high' | 'low' | 'critical' | 'unknown';
}

export interface ReportDetail {
  id: string;
  name: string;
  patientId: string;
  lab: string;
  collected: string;
  reported: string;
  pathologist: string;
  summary: string;
  results: ReportResult[];
  /** Live: the report's files (primary first), served at doctor/reports/:code/files/:fileId. */
  files?: { id: number; kind: string | null; primary: boolean }[];
}

export interface ConsultationHistoryEntry {
  id: string;
  patientId: string;
  date: string;
  mode: Mode;
  summary: string;
  duration: string;
  rxId: string;
}

export interface PrescriptionSummary {
  id: string;
  patientId: string;
  date: string;
  title: string;
  items: number;
  status: 'active' | 'completed' | 'cancelled';
}

export interface Vitals {
  bp: string;
  pulse: string;
  weight: string;
  spo2: string;
}

export interface ConsultationDraft {
  key: string;
  chiefComplaint: string;
  symptoms: string[];
  observations: string;
  assessment: string;
  diagnosis: string[];
  advice: string[];
  vitals: Vitals;
  savedAt?: string;
}

/** Telemedicine Practice Guidelines list, as the server derives it from the drug schedule. */
export type TpgList = 'prohibited' | 'O' | 'A' | 'B';

export interface CatalogMedicine {
  id: string;
  name: string;
  strength: string;
  salts: string[];
  /** Live: the pharmacy catalogue code (sent as items[].medicineCode). */
  code?: string;
  /** Live: drug schedule (otc, H, H1, X, G) and TPG list from the catalogue. */
  schedule?: string | null;
  tpgList?: TpgList | null;
  dosage: string;
  frequency: string;
  duration: string;
  food: string;
  instructions: string;
}

export interface AllergyOverride {
  allergens: string[];
  reason: string;
  at: string;
}

export interface PrescribedMedicine {
  name: string;
  strength: string;
  /** Live: the catalogue code and composition, kept through the server draft round-trip for the allergy and TPG checks. */
  medicineCode?: string;
  generic?: string;
  dosage: string;
  frequency: string;
  duration: string;
  food: string;
  instructions: string;
  allergyOverride?: AllergyOverride;
}

export interface FollowUp {
  required: boolean;
  date: string;
  mode: Mode;
  note: string;
  /** Set once the doctor has confirmed it on the follow-up screen. */
  scheduled?: boolean;
}

export type PrescriptionStatus = 'draft' | 'failed' | 'sent';

export interface Prescription {
  key: string;
  id: string;
  patientId: string;
  apptId?: string;
  date: string;
  /** Live: when it was issued ("5:44 PM"); a draft has none yet. */
  time?: string;
  diagnosis: string[];
  medicines: PrescribedMedicine[];
  advice: string[];
  investigations: string[];
  followUp: FollowUp;
  status: PrescriptionStatus;
  /** Set when the doctor has opened the review step at least once. */
  reviewed?: boolean;
  /** Live: in-clinic consultations send the issued prescription to the nearest partner pharmacy too. */
  mode?: 'video' | 'audio' | 'clinic';
  pharmacy?: { name: string; address: string | null; matchedBy: string; status: 'new' | 'viewed' | 'dispensed' | 'withdrawn' };
  /** Set once the doctor has withdrawn an issued prescription: it no longer stands. */
  cancelled?: { at: string | null; reason: string | null };
}

export interface AllergyConflict {
  allergen: string;
  ingredient: string;
  kind: 'direct' | 'cross-reactive';
  note?: string;
}

export type VerificationStatus = 'pending' | 'approved' | 'rejected';
export type DocumentState = 'verified' | 'review' | 'missing' | 'rejected';

export interface VerificationDocument {
  id: string;
  label: string;
  file: string;
  size: string;
  state: DocumentState;
  /** Live: false for an optional document (e.g. "other", uploaded only if the reviewer asks). Absent means required. */
  required?: boolean;
  /** Live: the reviewer's reason when the document was rejected. */
  note?: string;
  /** Uploaded in this session, so the doctor may still remove it. */
  userUploaded?: boolean;
  /** 0–100 while an upload is running. */
  progress?: number;
}

export interface DeclaredDetails {
  name: string;
  regNo: string;
  council: string;
  /** The main specialization (the title patients see). */
  specialization: string;
  /** Further specializations; patients find the doctor under each. */
  additionalSpecializations?: string[];
  qualification: string;
  experience: number;
  /** Asked at registration with the rest of the personal details; saved on the doctor's profile. */
  gender?: string;
}

export interface Qualification {
  degree: string;
  org: string;
  years: string;
  /** Live: the reviewer's verdict on this qualification. */
  state?: 'pending' | 'verified' | 'rejected';
  /** Live: the reviewer's reason when it was rejected. */
  note?: string;
}

export interface DoctorProfile {
  id: string;
  name: string;
  /** Live: as the doctor gave it at registration ('' until then). Admin and patients see it. */
  gender?: 'male' | 'female' | 'other' | '';
  shortName: string;
  firstName: string;
  photo: string;
  qualification: string;
  specialization: string;
  subSpecialization: string;
  title: string;
  experience: number;
  languages: string[];
  regNo: string;
  council: string;
  mobile: string;
  mobileMasked: string;
  email: string;
  hospital: string;
  clinic: string;
  /** The street address as entered and edited (live: the server's clinicAddress, without locality, city or PIN). */
  address: string;
  /** Live: the full address for display (address, locality, city – PIN). Never sent back. */
  addressLine?: string;
  city: string;
  pin: string;
  clinicPhone: string;
  timings: string;
  rating: number;
  reviews: number;
  consults: number;
  verified: boolean;
  /** Live: the account's standing (applicant, active, on_leave, suspended, inactive). */
  accountStatus?: string;
  about: string;
  fees: Record<Mode, number>;
  modesEnabled: Record<Mode, boolean>;
  freeFollowUp: boolean;
  acceptsInPerson: boolean;
}

export interface Session {
  from: string;
  to: string;
}

export interface WorkingDay {
  day: string;
  short: string;
  on: boolean;
  sessions: Session[];
  modes: Mode[];
}

export interface BlockedTime {
  id: string;
  reason: string;
  label: string;
  date: string;
  time: string;
  fromKey: string;
  toKey: string;
  allDay: boolean;
  from?: string;
  to?: string;
  note?: string;
}

export interface EarningRow {
  id: string;
  date: string;
  apptId: string;
  patient: string;
  mode: Mode;
  amount: number;
  status: 'settled' | 'processing' | 'no-show';
  /** Live: what earned it; a `reversal` is a refunded consultation taken back out (a negative amount). */
  kind?: 'consultation' | 'no_show' | 'late_cancel' | 'reversal';
  /** Live: the fee it was earned on and the KDC+ platform fee taken off it (amount = fee − commission). */
  fee?: number;
  commission?: number;
}

export interface EarningsSummary {
  today: number;
  week: number;
  month: number;
  byMode: Record<Mode, number>;
  consultsThisMonth: number;
  avgPerConsult: number;
  weekSeries: number[];
  monthSeries: number[];
  settledThisMonth: number;
}

export interface FailedPayout {
  amount: number;
  attempted: string;
  account: string;
  reason: string;
}

export interface Payout {
  available: number;
  pending: number;
  lastPayout: { amount: number; date: string };
  nextPayout: { date: string; cycle: string };
  failed?: FailedPayout;
  /** Live: sent to the bank and not yet confirmed paid (before TDS). */
  inTransit?: number;
}

/** Live: one payout in the doctor's history (GET doctor/payouts). */
export interface PayoutRecord {
  code: string;
  /** "18 Nov 2026" */
  cycle: string;
  consults: number;
  gross: number;
  commission: number;
  tds: number;
  net: number;
  status: 'scheduled' | 'on_hold' | 'processing' | 'paid' | 'failed';
  bank: string | null;
  utr: string | null;
  paidAt: string;
  failureReason: string | null;
}

export type BankStatus = 'verified' | 'verifying';

export interface BankAccount {
  name: string;
  holder: string;
  account: string;
  ifsc: string;
  branch: string;
  type: string;
  status: BankStatus;
  pan: string;
  panHolder: string;
}

export interface BankUpdate {
  holder: string;
  accountNumber: string;
  ifsc: string;
  type: string;
  pan: string;
}

export type NotificationCategory = 'Appointments' | 'Patients' | 'Payments' | 'System';

export interface DoctorNotification {
  id: string;
  group: string;
  category: NotificationCategory;
  title: string;
  body: string;
  time: string;
  unread: boolean;
  action?: string;
  screen?: string;
  apptId?: string;
  patientId?: string;
  /** Live: a lab report the notification is about (opens that report). */
  reportId?: string;
  /** Live: the support ticket the notification is about (opens that ticket). */
  ticketId?: string;
}

export interface TicketMessage {
  from: 'doctor' | 'support';
  at: string;
  name?: string;
  text: string;
  /** Live: ids of the files sent with the message. */
  attachments?: number[];
}

export interface SupportTicket {
  id: string;
  subject: string;
  status: 'in-progress' | 'open' | 'resolved';
  priority: string;
  created: string;
  updated: string;
  thread: TicketMessage[];
}

export interface PendingAction {
  id: string;
  kind: 'prescription' | 'report' | 'followup';
  title: string;
  body: string;
  action: string;
  screen: string;
  patientId?: string;
}

export interface SettingsState {
  apptBooked: boolean;
  patientWaiting: boolean;
  apptCancelled: boolean;
  reportUploaded: boolean;
  payoutCredited: boolean;
  productUpdates: boolean;
  biometricLock: boolean;
  language: string;
}

export interface PickedFile {
  name: string;
  size: number;
  uri: string;
}
