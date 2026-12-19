/**
 * Push notifications (Firebase Cloud Messaging), so a doctor hears about a patient in the
 * waiting room, a new booking or a payout while the app is closed. On only when Firebase is
 * configured for the build (android/app/google-services.json, ios GoogleService-Info.plist) and
 * the app is live; otherwise every function here is a no-op and the in-app inbox still works.
 *
 * - startPush (after sign-in): asks permission (Android 13+, iOS), registers this phone with the
 *   server (which also links this sign-in to it: the server only pushes to live sign-ins), and
 *   re-registers when Firebase rotates the token.
 * - In the foreground a push shows as the in-app notification banner (tap opens it) and refreshes the inbox (and the schedule,
 *   when it's about an appointment).
 * - Tapping a push (app in the background or closed) opens what it's about, like the inbox does.
 * - stopPush (sign-out): removes this phone from the account before the session ends.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import { LIVE } from '../services/config';
import { api, request } from '../services/live/http';
import { notificationTarget } from '../services/live/notifications';
import { installId } from '../store/storage';
import { showInAppPush } from '../store/inAppPush';

type Messaging = typeof import('@react-native-firebase/messaging');
type Remote = { notification?: { title?: string; body?: string }; data?: Record<string, unknown> } | null;

/** Where a push opens: a screen, and the appointment it's about (selected before opening). */
export interface PushRoute {
  screen: string;
  apptId?: string;
  reportId?: string;
  ticketId?: string;
}

const APP_VERSION: string = require('../../package.json').version;

/** The messaging module, or null when Firebase isn't configured for this build (or in demo mode). */
function firebase(): { m: Messaging; instance: ReturnType<Messaging['getMessaging']> } | null {
  if (!LIVE) return null;
  try {
    const { getApps } = require('@react-native-firebase/app') as typeof import('@react-native-firebase/app');
    if (!getApps().length) return null;
    const m = require('@react-native-firebase/messaging') as Messaging;
    return { m, instance: m.getMessaging() };
  } catch {
    return null;
  }
}

export const pushAvailable = () => firebase() !== null;

const text = (data: Record<string, unknown>, key: string) => (typeof data[key] === 'string' && data[key] ? (data[key] as string) : null);

/** Where a push opens, from its data ({ type, code, event }), by the inbox's own table. */
export function pushRoute(remote: Remote): PushRoute | null {
  const data = remote?.data ?? {};
  const type = text(data, 'type');
  if (!type) return null;
  const t = notificationTarget({ type, code: text(data, 'code'), event: text(data, 'event') });
  if (!t.screen) return null;
  return { screen: t.screen, ...(t.apptId ? { apptId: t.apptId } : {}), ...(t.reportId ? { reportId: t.reportId } : {}), ...(t.ticketId ? { ticketId: t.ticketId } : {}) };
}

const APPOINTMENT_TYPES = new Set(['appointment', 'consultation', 'waiting_room']);

/** A push came in: the inbox (and, for an appointment, the schedule) reloads from the server. */
function refresh(remote: Remote) {
  const { loadNotifications, loadTicket } = require('../services/live/sync-account') as typeof import('../services/live/sync-account');
  void loadNotifications().catch(() => undefined);
  const type = text(remote?.data ?? {}, 'type');
  if (type && APPOINTMENT_TYPES.has(type)) {
    const { syncOne } = require('../services/live/sync') as typeof import('../services/live/sync');
    void syncOne('schedule').catch(() => undefined);
  }
  // A reply from support shows at once in the ticket, even while it is open.
  const ticket = type === 'support_ticket' ? text(remote?.data ?? {}, 'code') : null;
  if (ticket) void loadTicket(ticket).catch(() => undefined);
  // Approved, rejected or sent back for documents: Home's registration card and the profile follow at once.
  if (type === 'verification') {
    const { syncOne } = require('../services/live/sync') as typeof import('../services/live/sync');
    void syncOne('account').catch(() => undefined);
  }
}

async function allowed(fb: NonNullable<ReturnType<typeof firebase>>): Promise<boolean> {
  if (Platform.OS === 'android') {
    if (Number(Platform.Version) < 33) return true;
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return r === PermissionsAndroid.RESULTS.GRANTED;
  }
  const status = await fb.m.requestPermission(fb.instance);
  return status === fb.m.AuthorizationStatus.AUTHORIZED || status === fb.m.AuthorizationStatus.PROVISIONAL;
}

/** PUT /me/devices/:installId (the server caps osVersion and appVersion at 32 characters). */
function register(fcmToken: string | null) {
  return api.put(`me/devices/${installId()}`, {
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    osVersion: String(Platform.Version).slice(0, 32),
    appVersion: APP_VERSION.slice(0, 32),
    fcmToken,
  });
}

let stop: (() => void) | null = null;
/** Bumped by every start and stop, so a start that's still awaiting after a stop gives up. */
let generation = 0;

/**
 * After sign-in (once per session). `open` navigates to what a tapped push is about; it's also
 * called with the push that launched the app, if any.
 */
export async function startPush(open: (route: PushRoute) => void): Promise<'on' | 'denied' | 'unavailable'> {
  const fb = firebase();
  if (!fb) return 'unavailable';
  stop?.();
  const mine = ++generation;
  const granted = await allowed(fb).catch(() => false);
  // Registered either way: the server lists this phone among the doctor's devices.
  const token = granted ? await fb.m.getToken(fb.instance).catch(() => null) : null;
  if (mine !== generation) return 'unavailable';
  await register(token).catch(() => undefined);
  if (mine !== generation) return 'unavailable';

  const offRefresh = fb.m.onTokenRefresh(fb.instance, (t) => void register(t).catch(() => undefined));
  const offMessage = fb.m.onMessage(fb.instance, (remote) => {
    refresh(remote as Remote);
    const title = remote.notification?.title;
    if (!title) return;
    const route = pushRoute(remote as Remote);
    showInAppPush({
      type: typeof remote.data?.type === 'string' ? remote.data.type : 'campaign',
      urgent: remote.data?.event === 'doctor.patient_waiting' || remote.data?.event === 'doctor.patient_still_waiting',
      title,
      body: remote.notification?.body,
      open: route ? () => open(route) : undefined,
    });
  });
  const offOpened = fb.m.onNotificationOpenedApp(fb.instance, (remote) => {
    refresh(remote as Remote);
    const route = pushRoute(remote as Remote);
    if (route) open(route);
  });
  stop = () => {
    offRefresh();
    offMessage();
    offOpened();
    stop = null;
  };
  // The push that started the app from closed.
  const initial = await fb.m.getInitialNotification(fb.instance).catch(() => null);
  const route = mine === generation ? pushRoute(initial as Remote) : null;
  if (route) open(route);
  return granted ? 'on' : 'denied';
}

/**
 * Sign-out: forget this phone on the server first (that needs the session), then locally. Call it
 * before the session store drops the token. Without a token (the session already ended) it only
 * stops listening; the server doesn't push to ended sessions anyway.
 */
export async function stopPush(sessionToken: string | null): Promise<void> {
  generation++;
  stop?.();
  if (!LIVE || !sessionToken) return;
  // No refresh: a session that already ended (deactivation) must not bounce to "session ended".
  await request('DELETE', `me/devices/${installId()}`, undefined, { refresh: false }).catch(() => undefined);
  const fb = firebase();
  if (fb) await fb.m.deleteToken(fb.instance).catch(() => undefined);
}

/** index.js: data that arrives while the app is closed needs a handler (the system shows the notification itself). */
export function registerBackgroundPush() {
  const fb = firebase();
  fb?.m.setBackgroundMessageHandler(fb.instance, async () => undefined);
}
