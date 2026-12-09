import { create } from 'zustand';

/** A report the patient shared for one appointment (lab result, scan, old prescription). */
export interface VisitReport {
  /** The document's id in the patient's records. */
  id: number;
  title: string;
  kind: 'prescription' | 'report' | 'other';
  /** ISO time it was shared. */
  sharedAt: string;
  /** The doctor has opened it (the patient sees "Seen by the doctor"). */
  viewed: boolean;
}

/**
 * Live: reports shared per appointment code, filled by loadAppointment (GET doctor/appointments/:code).
 * Kept apart from the appointments so a schedule refresh doesn't drop them.
 */
export const useVisitReports = create<{ byAppt: Record<string, VisitReport[]> }>()(() => ({ byAppt: {} }));

export const setVisitReports = (code: string, reports: VisitReport[]) => useVisitReports.setState((s) => ({ byAppt: { ...s.byAppt, [code]: reports } }));

export const markVisitReportViewed = (code: string, id: number) =>
  useVisitReports.setState((s) => ({ byAppt: { ...s.byAppt, [code]: (s.byAppt[code] ?? []).map((r) => (r.id === id ? { ...r, viewed: true } : r)) } }));

/** Where the file streams from: the appointment's own route, so it works without the record grant during the visit. */
export const visitReportPath = (code: string, id: number) => `doctor/appointments/${encodeURIComponent(code)}/documents/${id}/content`;
