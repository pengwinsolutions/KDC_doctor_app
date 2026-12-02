/**
 * Live: what each list screen reloads while it's open (polling, pull-to-refresh), and the
 * app-wide catch-up when the app returns to the foreground. No push is needed for any of it:
 * a doctor without notifications still sees a patient arrive in the waiting room.
 */
import { refreshTodayKey } from '../../utils/date';
import { loadBank, loadNotifications, loadVerification } from './sync-account';
import { useVerification } from '../../store/verification';
import { loadAppointments, loadAvailability } from './sync-schedule';
import { syncAll } from './sync';

/** Home: the day's list, duty, and the bell. */
export async function refreshHome(): Promise<void> {
  // Not verified yet: Home's registration checklist follows what the server still needs.
  const unverified = useVerification.getState().status !== 'approved';
  await Promise.all([loadAppointments(), loadAvailability(), loadNotifications(), loadBank().catch(() => undefined), ...(unverified ? [loadVerification()] : [])]);
}

/** The appointments list. */
export async function refreshAppointments(): Promise<void> {
  await loadAppointments();
}

/** Below this since the last catch-up, a quick switch away and back doesn't reload everything again. */
export const FOREGROUND_MIN_GAP_MS = 15_000;
let lastForeground = 0;

/**
 * Back in the foreground: "today" moves on if the day has changed, then everything reloads.
 * Skipped within FOREGROUND_MIN_GAP_MS of the last one. Failures are quiet (an outage is
 * shown by the next action the doctor takes).
 */
export async function foregroundSync(now = Date.now()): Promise<boolean> {
  refreshTodayKey(new Date(now));
  if (now - lastForeground < FOREGROUND_MIN_GAP_MS) return false;
  lastForeground = now;
  await syncAll().catch(() => undefined);
  return true;
}
