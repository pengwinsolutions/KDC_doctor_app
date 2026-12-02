import type { DoctorNotification } from '../../types';
import type { NotificationsService } from '../notifications';
import { api } from './http';

/** The doctor's inbox (/me/notifications): one call per notification, or "all read" when many. */
export const liveNotificationsService: NotificationsService = {
  async markRead(ids) {
    if (ids.length > 3) {
      await api.post('me/notifications/read-all', {});
      return;
    }
    await Promise.all(ids.map((id) => api.post(`me/notifications/${encodeURIComponent(id)}/read`, { read: true })));
  },
};

/** What a notification is about: the server's `data` ({ type, code }) and its event key. */
export interface NotificationSubject {
  type?: string | null;
  code?: string | null;
  event?: string | null;
}

export type NotificationTarget = Pick<DoctorNotification, 'action' | 'screen' | 'apptId' | 'reportId'>;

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
      return { screen: 'dr-support' };
    default:
      return {};
  }
}
