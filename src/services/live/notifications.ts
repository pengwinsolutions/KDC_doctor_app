import type { DoctorNotification } from '../../types';
import type { NotificationsService } from '../notifications';
import { api } from './http';

/** Most ids one bulk call takes (the server's MAX_BULK). */
const BULK = 100;

/**
 * The doctor's inbox (/me/notifications): exactly the notifications given are marked read (POST bulk,
 * in batches), never the whole inbox. Ids that aren't the server's numbers are skipped.
 */
export const liveNotificationsService: NotificationsService = {
  async markRead(ids) {
    const numeric = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    for (let i = 0; i < numeric.length; i += BULK) {
      await api.post('me/notifications/bulk', { ids: numeric.slice(i, i + BULK), action: 'read' });
    }
  },
};

/** What a notification is about: the server's `data` ({ type, code }) and its event key. */
export interface NotificationSubject {
  type?: string | null;
  code?: string | null;
  event?: string | null;
}

export type NotificationTarget = Pick<DoctorNotification, 'action' | 'screen' | 'apptId' | 'reportId' | 'ticketId'>;

/**
 * Where a notification leads in the app, from what it's about. One table for the inbox and for
 * a tapped push. Appointment screens need the booking code; without one, nothing opens.
 */
export function notificationTarget({ type, code, event }: NotificationSubject): NotificationTarget {
  const appt = code || undefined;
  switch (type) {
    case 'waiting_room':
      return appt ? { action: 'Join now', screen: 'dr-waiting-room', apptId: appt } : {};
    case 'consultation':
      if (!appt) return {};
      return event === 'doctor.patient_waiting' || event === 'doctor.patient_still_waiting' ? { action: 'Join now', screen: 'dr-waiting-room', apptId: appt } : { screen: 'dr-appointment-detail', apptId: appt };
    case 'appointment':
      return appt ? { screen: 'dr-appointment-detail', apptId: appt } : {};
    case 'lab_report':
      // The report itself when the push names it; else the list.
      return code ? { action: 'Review', screen: 'dr-report-detail', reportId: code } : { action: 'Review', screen: 'dr-reports' };
    case 'payout':
      return { screen: 'dr-payout' };
    case 'bank_account':
      return { screen: 'dr-bank' };
    case 'verification':
      return { screen: 'dr-verification' };
    case 'support_ticket':
      return code ? { screen: 'dr-ticket', ticketId: code } : { screen: 'dr-support' };
    default:
      return {};
  }
}
