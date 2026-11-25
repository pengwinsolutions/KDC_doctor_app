/**
 * Notifications: every kind opens the right screen (from the inbox or a tapped push, by one
 * table), and push registers this phone after sign-in and removes it at sign-out.
 */
import { notificationTarget } from '../src/services/live/notifications';
import { toNotification } from '../src/services/live/sync-account';
import { pushRoute } from '../src/notifications/push';

describe('where a notification opens', () => {
  it.each([
    ['appointment', 'doctor.appointment_booked', { screen: 'dr-appointment-detail', apptId: 'KDC-AP-1' }],
    ['appointment', 'doctor.appointment_cancelled', { screen: 'dr-appointment-detail', apptId: 'KDC-AP-1' }],
    ['appointment', 'doctor.appointment_rescheduled', { screen: 'dr-appointment-detail', apptId: 'KDC-AP-1' }],
    ['consultation', 'doctor.patient_waiting', { action: 'Join now', screen: 'dr-waiting-room', apptId: 'KDC-AP-1' }],
    ['consultation', 'consultation.ended', { screen: 'dr-appointment-detail', apptId: 'KDC-AP-1' }],
    ['waiting_room', 'doctor.patient_waiting', { action: 'Join now', screen: 'dr-waiting-room', apptId: 'KDC-AP-1' }],
    ['lab_report', 'doctor.report_uploaded', { action: 'Review', screen: 'dr-reports' }],
    ['payout', 'doctor.payout_paid', { screen: 'dr-payout' }],
    ['payout', 'doctor.payout_failed', { screen: 'dr-payout' }],
    ['bank_account', 'doctor.bank_reviewed', { screen: 'dr-bank' }],
    ['verification', 'doctor.verification_decided', { screen: 'dr-verification' }],
    ['support_ticket', 'doctor.support_replied', { screen: 'dr-support' }],
  ])('%s (%s)', (type, event, target) => {
    expect(notificationTarget({ type, code: 'KDC-AP-1', event })).toEqual(target);
  });

  it('opens nothing for an unknown kind, or an appointment without its code', () => {
    expect(notificationTarget({ type: 'campaign', code: 'KDC-CM-1' })).toEqual({});
    expect(notificationTarget({ type: 'appointment', code: null })).toEqual({});
    expect(notificationTarget({ type: 'consultation', code: '', event: 'doctor.patient_waiting' })).toEqual({});
  });

  it('the inbox uses the same table', () => {
    const n = toNotification({ id: 7, event: 'doctor.patient_waiting', category: 'Appointments', title: 'Asha is waiting', body: 'Ready', data: { type: 'consultation', code: 'KDC-AP-9' }, unread: true, createdAt: new Date().toISOString(), group: 'Today' });
    expect(n).toMatchObject({ id: '7', screen: 'dr-waiting-room', apptId: 'KDC-AP-9', action: 'Join now' });
  });

  it('a tapped push routes like the inbox, from its data', () => {
    expect(pushRoute({ data: { type: 'consultation', code: 'KDC-AP-9', event: 'doctor.patient_waiting' } })).toEqual({ screen: 'dr-waiting-room', apptId: 'KDC-AP-9' });
    expect(pushRoute({ data: { type: 'appointment', code: 'KDC-AP-9', event: 'doctor.appointment_booked' } })).toEqual({ screen: 'dr-appointment-detail', apptId: 'KDC-AP-9' });
    // The server sends a missing code as ''.
    expect(pushRoute({ data: { type: 'bank_account', code: '', event: 'doctor.bank_reviewed' } })).toEqual({ screen: 'dr-bank' });
    expect(pushRoute({ data: { type: 'campaign', code: 'KDC-CM-1', event: 'campaign' } })).toBeNull();
    expect(pushRoute({ data: {} })).toBeNull();
    expect(pushRoute(null)).toBeNull();
  });
});

describe('push registration', () => {
  beforeEach(() => jest.resetModules());

  it('is off in demo mode', async () => {
    const push = require('../src/notifications/push') as typeof import('../src/notifications/push');
    expect(push.pushAvailable()).toBe(false);
    await expect(push.startPush(jest.fn())).resolves.toBe('unavailable');
    await expect(push.stopPush('token')).resolves.toBeUndefined();
  });

  it('live: registers this phone, opens the push that launched the app, and removes the phone at sign-out', async () => {
    jest.doMock('../src/services/config', () => ({ LIVE: true, API_CONFIG: { useMock: false, baseUrl: 'http://test', timeoutMs: 1000 } }));
    const put = jest.fn(async () => undefined);
    const request = jest.fn(async () => undefined);
    jest.doMock('../src/services/live/http', () => ({ api: { put }, request }));
    const messaging = {
      getMessaging: () => 'instance',
      getToken: jest.fn(async () => 'fcm-1'),
      deleteToken: jest.fn(async () => undefined),
      onTokenRefresh: jest.fn(() => jest.fn()),
      onMessage: jest.fn(() => jest.fn()),
      onNotificationOpenedApp: jest.fn(() => jest.fn()),
      getInitialNotification: jest.fn(async () => ({ data: { type: 'consultation', code: 'KDC-AP-9', event: 'doctor.patient_waiting' } })),
      requestPermission: jest.fn(async () => 1),
      AuthorizationStatus: { AUTHORIZED: 1, PROVISIONAL: 2 },
      setBackgroundMessageHandler: jest.fn(),
    };
    jest.doMock('@react-native-firebase/app', () => ({ getApps: () => [{}] }), { virtual: true });
    jest.doMock('@react-native-firebase/messaging', () => messaging, { virtual: true });
    const push = require('../src/notifications/push') as typeof import('../src/notifications/push');
    const { installId } = require('../src/store/storage') as typeof import('../src/store/storage');

    const open = jest.fn();
    await expect(push.startPush(open)).resolves.toBe('on');
    const id = installId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(installId()).toBe(id);
    expect(put).toHaveBeenCalledWith(`me/devices/${id}`, expect.objectContaining({ fcmToken: 'fcm-1' }));
    const body = (put.mock.calls[0] as unknown[])[1] as { platform: string; osVersion: string; appVersion: string };
    expect(['android', 'ios']).toContain(body.platform);
    expect(body.appVersion.length).toBeLessThanOrEqual(32);
    expect(body.osVersion.length).toBeLessThanOrEqual(32);
    expect(open).toHaveBeenCalledWith({ screen: 'dr-waiting-room', apptId: 'KDC-AP-9' });

    await push.stopPush('session-token');
    expect(request).toHaveBeenCalledWith('DELETE', `me/devices/${id}`, undefined, { refresh: false });
    expect(messaging.deleteToken).toHaveBeenCalled();

    push.registerBackgroundPush();
    expect(messaging.setBackgroundMessageHandler).toHaveBeenCalled();
  });
});
